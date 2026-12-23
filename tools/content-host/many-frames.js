import {createCanvasStore} from '../../model/index.js'
import {mountCanvasRenderer} from '../../renderer/index.js'
import {getContentChannel} from '../../content-channel/index.js'
import {createEmbedGallery} from '../renderer-preview/embed-gallery.js'

const COUNT=24

// A board of 24 web pages opened at once (#854): every one is shown, and three at most are asked for at a time.
export async function openManyFrames({until,check}){
  const fixture=createEmbedGallery(),web=fixture.snapshot.store['shape:embed-web']
  for(const [id,record] of Object.entries(fixture.snapshot.store))if(record.typeName==='shape')delete fixture.snapshot.store[id]
  for(let index=0;index<COUNT;index++){
    const id=`shape:many-${index}`,url=`data:text/html,${encodeURIComponent(`<!doctype html><h1>${index}</h1>`)}`
    fixture.snapshot.store[id]={...web,id,x:index%6*200,y:Math.floor(index/6)*150,props:{...web.props,w:180,h:130,url}}
  }
  const raw=createCanvasStore(),host=document.createElement('div'),original=globalThis.fetch
  raw.loadStoreSnapshot(fixture.snapshot)
  host.style.cssText='position:fixed;inset:0;z-index:2147483645'
  document.body.append(host)
  let asking=0,most=0
  globalThis.fetch=async(url,options)=>{
    if(options?.method!=='POST'||url!=='/api/content-host/instances')return original(url,options)
    most=Math.max(most,++asking)
    try{return await original(url,options)}finally{asking--}
  }
  let renderer
  try{
    renderer=mountCanvasRenderer(host,{store:raw,pageId:fixture.viewState.currentPageId})
    const shown=()=>[...host.querySelectorAll('iframe[data-embed-content]')].filter(frame=>getContentChannel(frame)).length
    await until('24 个网页都画出来',()=>shown()===COUNT,()=>`画出来 ${shown()}/${COUNT}`)
    check('24 个网页一次打开都画出来',true)
    check('同时最多要三个，图片和保存不被堵住',most===3)
  }finally{renderer?.unmount();host.remove();globalThis.fetch=original}
}
