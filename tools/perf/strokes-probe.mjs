// These observation functions execute in the page. They never synthesize input. Only the new
// editor's stroke preview is read; the old editor's hooks went with it (#587).
export async function waitUntilReady(fixture){
  const deadline=performance.now()+60000
  while(performance.now()<deadline){
    const hook=window.__HICANVAS_STROKE_PREVIEW__
    const state=hook?.getState(fixture.targetId)
    if(state?.error||state?.lastError)throw new Error(state.error||state.lastError)
    const count=state?.renderedShapes
    if(count===fixture.count&&state?.ready){
      await document.fonts.ready
      const images=[...document.querySelectorAll('#canvas img')]
      if(images.length===fixture.counts.image&&images.every(image=>image.complete&&image.naturalWidth>0)){
        await Promise.all(images.map(image=>image.decode()))
        const camera=hook.getCamera()
        const point={x:(fixture.targetPoint.x+camera.x)*camera.z,y:(fixture.targetPoint.y+camera.y)*camera.z}
        const viewport={width:innerWidth,height:innerHeight,devicePixelRatio}
        const counts={nodes:document.querySelectorAll('*').length,paths:document.querySelectorAll('path').length}
        return {camera,point,documentShapes:count,renderedImages:images.length,viewport,...counts}
      }
    }
    await new Promise(resolve=>setTimeout(resolve,25))
  }
  throw new Error('笔迹数量、字体、图片或交互未在60秒内就绪。')
}
export function inspectState(fixture){
  const state=window.__HICANVAS_STROKE_PREVIEW__.getState(fixture.targetId),{shape,camera,selectedIds}=state
  if(state.lastError)throw new Error(state.lastError)
  const point={x:(fixture.targetPoint.x+camera.x)*camera.z,y:(fixture.targetPoint.y+camera.y)*camera.z}
  const at={x:shape.x,y:shape.y,rotation:shape.rotation,props:shape.props}
  return {camera,snapping:Boolean(state.snappingPreferences?.enabled),shape:at,selectedIds,selected:selectedIds.includes(fixture.targetId),point}
}
export async function resetCamera({camera}){
  await window.__HICANVAS_STROKE_PREVIEW__.resetCamera(camera)
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
}
export function getCamera(){return window.__HICANVAS_STROKE_PREVIEW__.getCamera()}
