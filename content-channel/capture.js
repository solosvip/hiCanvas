import {renderHtmlDraftDocument} from './capture-render.js'
import {createCaptureRealm,waitForCaptureFonts} from './capture-realm.js'
import {captureSize} from './capture-protocol.js'
import {contentAbort,contentError} from './words.js'

// This module is loaded again only inside the child-owned, same-origin neutral
// iframe via a fixed module src. No generated script, eval or parent capability.
if(globalThis.document?.documentElement?.hasAttribute('data-hicanvas-capture-realm')){
  Object.defineProperty(globalThis,'__hicanvasCaptureRender',{value:renderHtmlDraftDocument,configurable:true})
}

// Trial only (#974): each step asks this page's server for a file named after it, so that the check's list of requests says where it stood.
export async function captureDocument(host,options,signal,{film=false,videoFrames}={}){
  const mark=name=>{
    const step=host.document.createElement('script')
    step.src=new URL(`./stage-${name}-${Math.round(performance.now())}.js`,import.meta.url).href
    step.onerror=step.onload=()=>step.remove()
    host.document.head.append(step)
  }
  mark('begin')
  if(!captureSize(options))throw contentError('capture.tooLarge')
  const doc=host.document,cleanups=[]
  const aborted=()=>signal.throwIfAborted()
  const wait=promise=>new Promise((resolve,reject)=>{
    const cancel=()=>{cleanup();reject(signal.reason||contentAbort('cancelled'))}
    const cleanup=()=>signal.removeEventListener('abort',cancel)
    signal.addEventListener('abort',cancel,{once:true})
    Promise.resolve(promise).then(value=>{cleanup();resolve(value)},error=>{cleanup();reject(error)})
    if(signal.aborted)cancel()
  })
  let canvas,realm
  try{
    aborted()
    if(!film){
      const assets=[waitForCaptureFonts(doc,signal)]
      for(const image of Array.from(doc.images||[])){
        if(image.complete){assets.push(image.decode?.().catch(()=>{}));continue}
        assets.push(new Promise(resolve=>{
          const finish=()=>{cleanup();resolve()}
          const cleanup=()=>{image.removeEventListener('load',finish);image.removeEventListener('error',finish)}
          cleanups.push(cleanup)
          image.addEventListener('load',finish,{once:true});image.addEventListener('error',finish,{once:true})
        }))
      }
      // Preserve the old 2s settling period, but wait for assets within the bounded
      // capture deadline instead of returning a partially loaded image silently.
      const settled=new Promise(resolve=>{const timer=setTimeout(resolve,2000);cleanups.push(()=>clearTimeout(timer))})
      mark(`images-${doc.images.length}`)
      assets.forEach((asset,i)=>asset.then(()=>mark(`asset-${i}`)))
      await wait(Promise.all(assets))
      mark('assets')
      realm=await createCaptureRealm(doc,import.meta.url,signal)
      mark('realm')
      await wait(settled)
      mark(`settled-${doc.visibilityState}`)
      await wait(new Promise(resolve=>{
        if(!host.requestAnimationFrame){const timer=setTimeout(resolve,34);cleanups.push(()=>clearTimeout(timer));return}
        let frame=host.requestAnimationFrame(()=>{mark('frame');frame=host.requestAnimationFrame(resolve)})
        cleanups.push(()=>host.cancelAnimationFrame(frame))
      }))
    }else{
      // Old export waits in seekFilmFrame (seek, one export paint, fonts/images)
      // then decodes embedded video. Add no 2s screenshot settling or extra RAF.
      realm=await createCaptureRealm(doc,import.meta.url,signal)
    }
    mark('frames')
    aborted()
    // html2canvas cannot stop its clone/render pass. Retain the single capture
    // slot until it finishes, then discard pixels on cancel without transferring.
    canvas=await realm.render(doc,{...options,freezeAtCurrentFrame:true,videoFrames,captureSignal:signal})
    mark('drawn')
    aborted()
    const result={width:canvas.width,height:canvas.height,pixels:canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data.buffer}
    return result
  }finally{
    for(const cleanup of cleanups)cleanup()
    if(canvas){canvas.width=0;canvas.height=0}
    realm?.dispose()
  }
}
