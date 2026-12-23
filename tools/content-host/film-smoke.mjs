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

// The film page opened and `steps` (film-probe.js's controls, by name) gone through in turn; what they left is written
// beside the check's other files under the sample's name.
export async function filmSmoke(window,manifest){
  const contents=window.webContents,evaluate=code=>contents.executeJavaScript(code),{steps,sample:key}=manifest
  const until=async predicate=>{
    const end=Date.now()+90000
    while(Date.now()<end){
      if(await predicate())return
      await delay(20)
    }
    throw new Error('影片原生回归等待超时')
  }
  const write=(name,bytes)=>writeFile(join(manifest.output,key+name),bytes)
  await window.loadURL(manifest.url+'/tools/content-host/film.html')
  await until(()=>evaluate('typeof window.startFilmPreview==="function"'))
  await evaluate(`window.startFilmPreview(${JSON.stringify({font:manifest.captureFont})})`)
  await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))')
  const seconds={}
  for(const step of steps){
    const started=performance.now()
    const point=await evaluate(`(r=>({x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}))(
      document.querySelector('#${step}').getBoundingClientRect())`)
    contents.sendInputEvent({type:'mouseMove',...point})
    for(const type of ['mouseDown','mouseUp'])contents.sendInputEvent({type,...point,button:'left',clickCount:1})
    await until(async()=>{
      const {completed,error,times}=await evaluate(`(({completed,error,artifacts:{elapsed,slow,slowAudio}})=>
        ({completed,error,times:{elapsed,slow,slowAudio}}))(window.__filmSmoke)`)
      if(error)throw new Error(step+' '+error+' '+JSON.stringify({completed,times}))
      return completed.includes(step)
    })
    seconds[step]=Math.round((performance.now()-started)/100)/10
  }
  const left=await evaluate('({checks:window.__filmSmoke.checks,artifacts:window.__filmSmoke.artifacts})')
  const {checks,artifacts:{mp4,pcm,frames,legacy,systemFont,...artifacts}}=left
  const asBytes=text=>Buffer.from(text.split(',').at(-1),'base64')
  if(mp4){
    for(const [index,frame]of frames.entries())await write('-frame-'+index+'.png',asBytes(frame.png))
    for(const [index,channel]of pcm.entries())await write('-pcm-'+index+'.f32',asBytes(channel))
    await write('.mp4',asBytes(mp4))
  }
  if(legacy){
    for(const [index,channel]of legacy.pcm.entries())await write('-legacy-pcm-'+index+'.f32',asBytes(channel))
    artifacts.legacy={bytes:legacy.bytes}
  }
  if(systemFont)artifacts.systemFont=await systemFontWords(contents,systemFont,(name,png)=>write('-system-font-'+name+'.png',png))
  await evaluate('window.__filmSmoke.dispose()')
  return{checks,artifacts,frames:frames?.map(({time})=>time),steps,seconds}
}
