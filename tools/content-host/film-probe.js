import {ALL_FORMATS,AudioBufferSink,AudioBufferSource,BlobSource,Input,Output,VideoSampleSink} from 'mediabunny'
import {renderCowartFilmMp4} from '../../src/filmExport.js'
import {loadGeneratedFrame} from '../../renderer/index.js'
import {filmFixture,faultFilm,delayedFilm,delayedAudioFilm,legacyAudioFilm,systemFontFilm,SYSTEM_FONT_FILM} from './film-fixture.js'

const asData=blob=>new Promise(resolve=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.readAsDataURL(blob)})
function bytesBase64(values){let text='';const bytes=new Uint8Array(values.buffer,values.byteOffset,values.byteLength);for(let index=0;index<bytes.length;index+=4096)text+=String.fromCharCode(...bytes.subarray(index,index+4096));return btoa(text)}
// What the AAC sound decodes to: how loud film-fixture.js's two tones are in it, per channel (the
// music, 220 Hz all along, more to the left; the effect, 880 Hz from 0.5 to 0.65 s, more to the
// right), and where the effect is first heard.
async function decodedSound(track){
  const sound=[new Float32Array(96000),new Float32Array(96000)];let samples=0
  for await(const {buffer,timestamp}of new AudioBufferSink(track).buffers()){
    const at=Math.round(timestamp*48000)
    for(const [channel,out]of sound.entries()){
      const data=buffer.getChannelData(channel)
      for(let index=0;index<data.length;index++)if(at+index>=0&&at+index<out.length)out[at+index]=data[index]
    }
    samples=Math.max(samples,at+buffer.length)
  }
  const level=(data,hz,from,to)=>{
    const start=Math.round(from*48000),end=Math.round(to*48000);let re=0,im=0
    for(let index=start;index<end;index++){const turn=2*Math.PI*hz*index/48000;re+=data[index]*Math.cos(turn);im+=data[index]*Math.sin(turn)}
    return 2*Math.hypot(re,im)/(end-start)
  }
  let heard=.4
  while(heard<.7&&level(sound[1],880,heard,heard+.005)<.1)heard+=.001
  const all=(hz,from,to)=>sound.map(data=>level(data,hz,from,to))
  return{samples,music:all(220,.1,.4),effectBefore:all(880,.1,.4),effect:all(880,.56,.64),effectHeardAt:Math.round(heard*1000)/1000}
}
// A film as the board shows it, drawn as large as its exported frames (twice over), at a place of the page.
async function showFilm(html,{left,top}){
  const publication=await loadGeneratedFrame(html)
  const iframe=document.createElement('iframe')
  iframe.setAttribute('sandbox',publication.attributes.sandbox)
  iframe.style.cssText=`position:fixed;left:${left}px;top:${top}px;width:160px;height:90px;border:0;transform:scale(2);transform-origin:0 0`
  await new Promise(resolve=>{
    iframe.addEventListener('load',resolve,{once:true})
    iframe.src=publication.attributes.src
    document.body.append(iframe)
  })
  return{
    at:{x:left,y:top,width:320,height:180},
    async dispose(){
      iframe.remove()
      await publication.dispose()
    },
  }
}
// A busy Mac can take more than a second over one step (loading the page, starting the encoder), and a step
// limit covers every step of an export. So a case sets one only when it waits a limit out on purpose, long
// enough for the other steps. The case of the sound's total limit waits out seven of them, so its step is shorter (#840).
const STEP_LIMIT=8000,HARD_STEP=3000
window.startFilmPreview=async({font})=>{
  const checks=[],artifacts={},html=await filmFixture(font)
  const check=(name,value)=>{checks.push({name,pass:!!value});if(!value)throw new Error(name)}
  let pcm,cancels=0,hideShown
  const add=AudioBufferSource.prototype.add,cancel=Output.prototype.cancel
  AudioBufferSource.prototype.add=function(buffer){pcm=Array.from({length:buffer.numberOfChannels},(_,index)=>bytesBase64(buffer.getChannelData(index)));return add.call(this,buffer)}
  Output.prototype.cancel=async function(){await cancel.call(this);check('失败的真实编码器进入canceled状态',this.state==='canceled');cancels++}
  const controls={
    async render(){
      const started=performance.now()
      let permissionsChecked=false
      const blob=await renderCowartFilmMp4({html,width:160,height:90,duration:1,onProgress(value){
        if(value<=0||permissionsChecked)return
        const permissions=document.querySelector('iframe')?.sandbox
        check('导出iframe只保留原有脚本和独立来源权限，不开放表单弹窗',permissions?.length===2&&permissions.contains('allow-scripts')&&permissions.contains('allow-same-origin'))
        permissionsChecked=true
      }})
      artifacts.elapsed=performance.now()-started;artifacts.mp4=await asData(blob);artifacts.pcm=pcm
      check('真实编码返回MP4文件',blob.type==='video/mp4'&&blob.size>1000)
      const input=new Input({source:new BlobSource(blob),formats:ALL_FORMATS})
      try{
        const track=await input.getPrimaryVideoTrack(),audio=await input.getPrimaryAudioTrack(),frames=[]
        check('MP4同时包含视频和音频轨道',!!track&&!!audio)
        for await(const sample of new VideoSampleSink(track).samples()){
          try{const canvas=document.createElement('canvas');canvas.width=sample.displayWidth;canvas.height=sample.displayHeight;sample.draw(canvas.getContext('2d'),0,0,canvas.width,canvas.height);frames.push({time:sample.timestamp,png:canvas.toDataURL()});canvas.width=canvas.height=0}finally{sample.close()}
        }
        check('MP4完整解码30帧',frames.length===30);artifacts.frames=frames
        check('输出尺寸沿用两倍像素比',track.displayWidth===320&&track.displayHeight===180)
        artifacts.audioDuration=await audio.computeDuration()
        check('音轨包含整段音乐与音效',artifacts.audioDuration>=.99&&artifacts.audioDuration<1.1&&pcm.length===2)
        artifacts.file={
          video:await track.getCodecParameterString(),audio:await audio.getCodecParameterString(),bytes:blob.size,
          width:track.displayWidth,height:track.displayHeight,colorSpace:await track.getColorSpace(),frames:frames.length,
          videoDuration:await track.computeDuration(),audioDuration:artifacts.audioDuration,
          sampleRate:await audio.getSampleRate(),channels:await audio.getNumberOfChannels(),
        }
        check('画面是 H.264，声音是 AAC',await track.getCodec()==='avc'&&await audio.getCodec()==='aac')
        check('声音是 48 千赫双声道',artifacts.file.sampleRate===48000&&artifacts.file.channels===2)
        check('画面正好 1 秒，30 帧按每秒 30 帧排开',Math.abs(artifacts.file.videoDuration-1)<.001&&frames.every((frame,index)=>Math.abs(frame.time-index/30)<.001))
        const {music,effect,effectBefore}=artifacts.decoded=await decodedSound(audio)
        check('解出来的声音里有音乐，偏左（'+music+'）',music[0]>.08&&music[1]>.05&&music[0]>music[1]*1.2)
        check('解出来的声音里 0.5 秒后有音效，偏右，之前没有（'+effect+'，之前 '+effectBefore+'）',effect[1]>.12&&effect[1]>effect[0]*1.2&&Math.max(...effectBefore)<.01)
      }finally{input.dispose()}
      check('成功后导出iframe已经移除',document.querySelectorAll('iframe').length===0)
    },
    async failures(){
      artifacts.failures=[]
      for(const kind of ['cancel','timeout','reload','unload','invalid-pixels']){
        const abort=new AbortController(),before=cancels,progress=[];let returned,error
        const limit=kind==='timeout'?{taskTimeout:STEP_LIMIT}:{}
        try{returned=await renderCowartFilmMp4({html:faultFilm(kind),width:160,height:90,duration:1,signal:abort.signal,...limit,onProgress(value){
          progress.push(value);if(value<=0)return
          if(kind==='cancel')abort.abort()
          if(kind==='reload'){const iframe=document.querySelector('iframe');iframe.src=iframe.src}
          if(kind==='unload')document.querySelector('iframe').remove()
        }})}catch(value){error=value}
        check(kind+'：已经消费一帧后才触发失败（'+error?.message+'）',progress.some(value=>value>0))
        check(kind+'：没有返回半截MP4',!returned&&!!error)
        check(kind+'：实际释放编码器和导出iframe',cancels===before+1&&document.querySelectorAll('iframe').length===0)
        const patterns={cancel:/取消|abort/i,timeout:/超时|时限/,reload:/加载|失效/,unload:/卸载|失效/, 'invalid-pixels':/像素/}
        check(kind+'：保留明确失败原因',patterns[kind].test(error.message))
        artifacts.failures.push({kind,error:error.message,canceled:true})
      }
    },
    async slow(){
        const start=performance.now(),blob=await renderCowartFilmMp4({html:delayedFilm(html),width:160,height:90,duration:1})
        artifacts.slow={elapsed:performance.now()-start,bytes:blob.size}
        check('素材10秒加视频6秒的真实隔离路径成功',blob.size>1000&&artifacts.slow.elapsed>=16000)
    },
    async customTimeout(){
      let error
      const late=`new Promise(resolve=>setTimeout(resolve,${STEP_LIMIT+4000}))`
      const timed=html+`<script>const seek=CowartFilm.seek;CowartFilm.seek=async function(t){await ${late};return seek.call(this,t)};<\/script>`
      try{await renderCowartFilmMp4({html:timed,width:160,height:90,duration:1,taskTimeout:STEP_LIMIT})}catch(value){error=value}
      check('自定义taskTimeout确实到达真实子页定位步骤（'+error?.message+'）',/内容导出步骤超时/.test(error?.message))
    },
    async slowAudio(){
      const start=performance.now(),blob=await renderCowartFilmMp4({html:delayedAudioFilm(html),width:160,height:90,duration:1})
      artifacts.slowAudio={elapsed:performance.now()-start,bytes:blob.size}
      check('音轨各步骤6秒，总18秒的真实隔离路径成功',blob.size>1000&&artifacts.slowAudio.elapsed>=18000)
    },
    async audioLimit(){
      let result,error
      const before=cancels
      const stalled={html:faultFilm('audio-hard',HARD_STEP),width:160,height:90,duration:1,taskTimeout:HARD_STEP}
      try{
        result=await renderCowartFilmMp4(stalled)
      }catch(value){
        error=value
      }
      artifacts.audioHardError=error?.message
      check('音轨持续合法进展也无法超过7T硬上限（'+error?.message+'）',!result&&/总时限/.test(error?.message))
      check('音轨初始化硬超时不创建编码器或遗留iframe',cancels===before&&document.querySelectorAll('iframe').length===0)
    },
    async phaseFailures(){
      const descriptor=Object.getOwnPropertyDescriptor(MessagePort.prototype,'onmessage')
      let fault
      // Observe the documented platform message boundary. Product handlers and
      // child stages still execute; only the external user action is injected.
      Object.defineProperty(MessagePort.prototype,'onmessage',{...descriptor,set(handler){
        descriptor.set.call(this,handler&&function(event){
          const data=event.data
          if(fault&&!fault.observed&&data?.type==='film-stage'&&data.frame===1&&data.stage===fault.phase){
            fault.observed=true
            if(fault.mode==='cancel')fault.abort.abort();else document.querySelector('iframe').remove()
          }
          return handler.call(this,event)
        })
      }})
      artifacts.phaseFailures=[]
      try{
        for(const phase of ['seek','paint','assets','video-source','video-decode','capture'])for(const mode of ['cancel','unload']){
          const before=cancels;fault={phase,mode,abort:new AbortController(),observed:false};let result,error
          try{result=await renderCowartFilmMp4({html,width:160,height:90,duration:1,signal:fault.abort.signal})}catch(value){error=value}
          // Its own words, so that an encoder that was not to be had is told from a stop that did not work (encoder-retry.mjs).
          check(phase+' '+mode+'：到了这一步才中止（'+error?.message+'）',fault.observed)
          check(phase+' '+mode+'：中止后不返回MP4',!!error&&!result)
          check(phase+' '+mode+'：真实编码器中止并移除iframe',cancels===before+1&&document.querySelectorAll('iframe').length===0)
          artifacts.phaseFailures.push({phase,mode,error:error.message,canceled:true});fault=null
        }
      }finally{fault=null;Object.defineProperty(MessagePort.prototype,'onmessage',descriptor)}
    },
    async legacy(){
      const blob=await renderCowartFilmMp4({html:legacyAudioFilm(html),width:160,height:90,duration:1})
      check('没有renderAudio的旧Web Audio影片仍完整导出',blob.size>1000&&document.querySelectorAll('iframe').length===0)
      artifacts.legacy={bytes:blob.size,pcm}
    },
    // The words as the film has them, and as the page shows them: slanted, and upright to tell the two apart (film-smoke.mjs).
    async systemFont(){
      const blob=await renderCowartFilmMp4({html:systemFontFilm('italic'),...SYSTEM_FONT_FILM})
      const input=new Input({source:new BlobSource(blob),formats:ALL_FORMATS})
      const canvas=document.createElement('canvas')
      try{
        const sample=await new VideoSampleSink(await input.getPrimaryVideoTrack()).getSample(0)
        canvas.width=sample.displayWidth
        canvas.height=sample.displayHeight
        sample.draw(canvas.getContext('2d'),0,0,canvas.width,canvas.height)
        sample.close()
      }finally{input.dispose()}
      const slanted=await showFilm(systemFontFilm('italic'),{left:0,top:400})
      const upright=await showFilm(systemFontFilm('normal'),{left:400,top:400})
      hideShown=()=>Promise.all([slanted.dispose(),upright.dispose()])
      artifacts.systemFont={film:canvas.toDataURL(),slanted:slanted.at,upright:upright.at}
    },
  }
  for(const [key,run]of Object.entries(controls)){
    const button=document.createElement('button');button.id=key;button.textContent=key
    button.onclick=async()=>{try{await run();window.__filmSmoke.completed.push(key)}catch(error){window.__filmSmoke.error=error.message+'\n'+error.stack}}
    document.querySelector('#controls').append(button)
  }
  const dispose=async()=>{
    await hideShown?.()
    AudioBufferSource.prototype.add=add
    Output.prototype.cancel=cancel
  }
  window.__filmSmoke={checks,artifacts,completed:[],error:null,dispose}
}
