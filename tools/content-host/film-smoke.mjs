import {writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {pngPixels} from '../png-pixels.mjs'

// How much of the light words on a dark ground in one picture is not as in another of the same size, 0 all the same and
// about 1 nothing in common, at the best of the places up to `reach` pixels off: a frame's words are placed by whole points.
function wordsApart(seen,wanted,reach=3){
  const {width,height}=wanted
  const light=({data},x,y)=>{
    const at=(y*width+x)*4
    return(data[at]+data[at+1]+data[at+2])/3
  }
  const ground=light(wanted,0,0)
  let best={apart:Infinity}
  for(let dy=-reach;dy<=reach;dy++)for(let dx=-reach;dx<=reach;dx++){
    let differs=0,ink=0
    for(let y=reach;y<height-reach;y++)for(let x=reach;x<width-reach;x++){
      const wants=light(wanted,x,y)
      differs+=Math.abs(light(seen,x+dx,y+dy)-wants)
      ink+=Math.abs(wants-ground)
    }
    const apart=ink?differs/ink:Infinity
    if(apart<best.apart)best={apart:Math.round(apart*1000)/1000,dx,dy}
  }
  return best
}

// The slanted words in the system's font (#888): the film has them, slanted, as the page shows the same film.
async function systemFontWords(contents,{film,slanted,upright},save){
  const seen=Buffer.from(film.split(',')[1],'base64')
  await save('film',seen)
  const fromPage=async(name,rect)=>{
    const png=(await contents.capturePage(rect)).toPNG()
    await save(name,png)
    return wordsApart(pngPixels(seen),pngPixels(png))
  }
  const words={slanted:await fromPage('slanted',slanted),upright:await fromPage('upright',upright)}
  console.log('系统字体的粗斜体字，影片和页面差多少：'+JSON.stringify(words))
  if(!(words.slanted.apart<.35&&words.upright.apart>2*words.slanted.apart)){
    throw new Error('影片里的粗斜体字没画出来、不斜，或和页面上的对不上 '+JSON.stringify(words))
  }
  return words
}

export async function filmSmoke(window,manifest){
  const contents=window.webContents,evaluate=code=>contents.executeJavaScript(code)
  const until=async predicate=>{const end=Date.now()+90000;while(Date.now()<end){const result=await predicate();if(result)return result;await delay(20)}throw new Error('影片原生回归等待超时')}
  await window.loadURL(manifest.url+'/tools/content-host/film.html')
  await until(()=>evaluate('typeof window.startFilmPreview==="function"'))
  await evaluate(`window.startFilmPreview(${JSON.stringify({font:manifest.captureFont})})`)
  await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))')
  await contents.capturePage();await delay(100)
  const clicks=[]
  for(const key of ['render','slow','audio','failures','customTimeout','phaseFailures','legacy','systemFont']){
    const point=await evaluate(`(()=>{const r=document.querySelector('#${key}').getBoundingClientRect();return{x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`)
    contents.sendInputEvent({type:'mouseMove',...point})
    for(const type of ['mouseDown','mouseUp'])contents.sendInputEvent({type,...point,button:'left',clickCount:1})
    await until(async()=>{const state=await evaluate('({done:window.__filmSmoke.completed,error:window.__filmSmoke.error,elapsed:window.__filmSmoke.artifacts.elapsed,slow:window.__filmSmoke.artifacts.slow,slowAudio:window.__filmSmoke.artifacts.slowAudio})');if(state.error)throw new Error(key+' '+state.error+' '+JSON.stringify(state));return state.done.includes(key)})
    clicks.push(key)
  }
  const state=await evaluate('({checks:window.__filmSmoke.checks,artifacts:window.__filmSmoke.artifacts})'),key=manifest.sample
  for(const [index,frame]of state.artifacts.frames.entries())await writeFile(join(manifest.output,key+'-frame-'+index+'.png'),Buffer.from(frame.png.split(',')[1],'base64'))
  for(const [index,channel]of state.artifacts.pcm.entries())await writeFile(join(manifest.output,key+'-pcm-'+index+'.f32'),Buffer.from(channel,'base64'))
  for(const [index,channel]of state.artifacts.legacy.pcm.entries())await writeFile(join(manifest.output,key+'-legacy-pcm-'+index+'.f32'),Buffer.from(channel,'base64'))
  state.artifacts.legacy={bytes:state.artifacts.legacy.bytes}
  const saveWords=(name,png)=>writeFile(join(manifest.output,key+'-system-font-'+name+'.png'),png)
  state.artifacts.systemFont=await systemFontWords(contents,state.artifacts.systemFont,saveWords)
  await writeFile(join(manifest.output,key+'.mp4'),Buffer.from(state.artifacts.mp4.split(',')[1],'base64'))
  const {mp4,pcm,frames,...artifacts}=state.artifacts
  await evaluate('window.__filmSmoke.dispose()')
  return{checks:state.checks,artifacts,frames:frames.map(({time})=>time),clicks}
}
