import {isolatedContentSandbox,EMBED_RELAY_HOST,PLACES_SCRIPT,placed} from '../content-channel/index.js'
import {serveEmbedRelay} from './content-embed-relay.mjs'
import { createServer } from 'node:http'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import {readChannelAssets} from './content-channel-assets.mjs'
import {createGistPublication} from './content-gist.mjs'
import {contentDefaults,shownFontsIn} from './content-defaults.mjs'
import { serviceError } from './words.mjs'
import { awakeTime } from './awake-time.mjs'
import { createWaitingLine } from './waiting-line.mjs'
import { sendFile } from './send-file.mjs'

const onePage=html=>({path:'/document.html',files:new Map([['/document.html',{bytes:Buffer.from(html),type:'text/html; charset=utf-8'}]])})

// Read-only, disposable publications; no canvas API or network proxy, and of the file system only the files that
// `prepare` says a page uses, each opened when it is asked for (`open`) and sent as it is read.
// A publication lasts `ttl` from the last word of the page that shows it, in the time `now` counts (the service's
// waking time); that page says every minute that it is still there (renderer/content-lease.js). What limits them is
// `maxTotalBytes`. When there is no room, those not heard of for `silence` go first, the longest silent before the
// others: their pages were closed without a word (#854).
export function createContentHost({now=awakeTime(),ttl=30*60*1000,silence=150*1000,maxHtmlBytes=5*1024*1024,maxTotalBytes=128*1024*1024,maxInstances=512,
  wait=10000,maxWaiting=16,prepare=async html=>onePage(html)} = {}) {
  const instances=new Map()
  // Four are made ready at a time: more come at once when a board opens, or two windows do.
  const inTurn=createWaitingLine({atOnce:4,wait,most:maxWaiting,refuse:()=>serviceError('content.hostBusy',[],429)})
  let listening,closed=false,usedBytes=0
  function remove(instance) { if(instances.delete(instance.hostname)) usedBytes-=instance.size }
  function sweep() { const time=now();for(const instance of instances.values()) if(time-instance.heardAt>=ttl)remove(instance) }
  function makeRoom(size) {
    const time=now(),full=()=>instances.size>=maxInstances||usedBytes+size>maxTotalBytes
    const silent=[...instances.values()].filter(instance=>time-instance.heardAt>=silence).sort((one,other)=>one.heardAt-other.heardAt)
    while(full()&&silent.length)remove(silent.shift())
    if(full())throw serviceError('content.hostFull',[],507)
  }
  const timer=setInterval(sweep,Math.min(ttl,60000));timer.unref()
  const server=createServer((req,res)=>{
    sweep()
    // Beside the publications, one fixed page that frames a player (content-embed-relay.mjs).
    if(req.headers.host===`${EMBED_RELAY_HOST}:${server.address().port}`)return serveEmbedRelay(req,res)
    const instance=instances.get(req.headers.host)
    if(!instance){res.writeHead(403).end();return}
    if(!['GET','HEAD'].includes(req.method)){res.writeHead(405).end();return}
    let path
    try{path=new URL(req.url,'http://localhost').pathname}catch{res.writeHead(400).end();return}
    const file=instance.files.get(path)
    if(!file){res.writeHead(404).end();return}
    const sandbox=isolatedContentSandbox(`http://${instance.hostname}`,{port:server.address().port,parentOrigin:instance.parentOrigin,kind:instance.kind})
    const policy=instance.policy?`sandbox ${sandbox}; ${instance.policy}; frame-ancestors ${instance.parentOrigin}`:`sandbox ${sandbox}; frame-ancestors ${instance.parentOrigin} 'self'`
    const headers={
      'content-type':file.type,'cache-control':instance.forExport?'private, max-age=86400, immutable':'no-store','content-security-policy':policy,
      'x-content-type-options':'nosniff','referrer-policy':'no-referrer','cross-origin-resource-policy':'same-origin',
    }
    // One that is missing is not there, for the page to go on without.
    if(file.open){file.open().then(opened=>sendFile(req,res,opened,headers),()=>{res.writeHead(404).end()}).catch(()=>res.destroy());return}
    res.writeHead(200,{...headers,'content-length':file.bytes.length})
    res.end(req.method==='HEAD'?undefined:file.bytes)
  })
  async function info() {
    if(closed)throw serviceError('content.hostClosed',[],503)
    listening ||= new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)})
    await listening
    return {port:server.address().port,leaseMs:ttl}
  }
  function authorize(id,token) {
    sweep()
    const instance=[...instances.values()].find(value=>value.id===id)
    const supplied=typeof token==='string'?Buffer.from(token):Buffer.alloc(0)
    if(!instance||supplied.length!==Buffer.byteLength(instance.revokeToken)||!timingSafeEqual(supplied,Buffer.from(instance.revokeToken))){
      throw serviceError('content.instanceInvalid',[],403)
    }
    return instance
  }
  async function registerPublication({html,parentOrigin,context={},publication,language,forExport=false}) {
      if(publication)html=publication.files.get(publication.path).bytes.toString('utf8')
      if(typeof html!=='string'||!html.trim())throw serviceError('content.htmlNeeded')
      if(Buffer.byteLength(html)>maxHtmlBytes)throw serviceError('content.htmlTooLarge',[],413)
      if(typeof parentOrigin!=='string'||!/^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/.test(parentOrigin)){
        throw serviceError('content.parentInvalid',[],403)
      }
      return inTurn(async()=>{
      const {port}=await info()
      // What is shown can be edited: each element says where its author wrote it, for the words to go back there (#876).
      const prepared=publication||await prepare(forExport?html:placed(html),{...context,parentOrigin})
      const assets=publication?null:await readChannelAssets()
      // Editing puts the words changed into the author's file, inside the content
      // realm. That immutable original is instance-local plain text, charged to the
      // same user-content memory budget; it is never fetched by the parent.
      const editSource=Buffer.from(html)
      const size=[...prepared.files.values()].reduce((sum,file)=>sum+(file.bytes?.length??0),0)+(publication?0:editSource.length)
      sweep()
      if(closed)throw serviceError('content.hostClosed',[],503)
      makeRoom(size)
      const id=randomBytes(24).toString('hex'),hostname=`${id}.localhost:${port}`,revokeToken=randomBytes(24).toString('hex')
      const prefix='/.hicanvas-channel/'+id+'/',files=new Map(prepared.files)
      if(!publication){
      files.set(prefix+'edit-source.txt',{bytes:editSource,type:'text/plain; charset=utf-8'})
      for(const [name,bytes] of assets)files.set(prefix+name,{bytes,type:'text/javascript; charset=utf-8'})
      const document=files.get(prepared.path)
      const source=prefix+'bootstrap.js?instance='+id+'&parent='+encodeURIComponent(parentOrigin)
      const script=`<script type="module" src="${source}"></script>`
      const original=document.bytes.toString('utf8')
      const first=(forExport?'':PLACES_SCRIPT)+script+contentDefaults(original,language)
      const shown=shownFontsIn(original,language)
      const injected=/^\s*<!doctype[^>]*>/i.test(shown)?shown.replace(/^(\s*<!doctype[^>]*>)/i,'$1'+first):first+shown
      files.set(prepared.path,{...document,bytes:Buffer.from(injected)})
      }
      // User-content quota is unchanged. The finite bridge is shared host code.
      const instance={id,hostname,parentOrigin,revokeToken,files,size,heardAt:now(),kind:publication?'gist':'generated',policy:publication?.policy,forExport}
      instances.set(hostname,instance);usedBytes+=size
      return {id,url:`http://${hostname}${prepared.path}`,revokeToken,leaseMs:ttl}
      })
  }
  return {
    info,
    // `language`: the 界面语言 of the page that shows it. `forExport`: a film to be drawn frame by frame, each in a
    // document of its own that asks for the film's files again; the browser may keep them (#859).
    register({html,parentOrigin,language,forExport,...context}){
      return registerPublication({html,parentOrigin,context,language,forExport:forExport===true})
    },
    // `language`: the one the page's words are in (content-gist.mjs).
    async registerGist(options){
      const allowed=['gistId','parentOrigin','language']
      if(!options||typeof options!=='object'||Array.isArray(options)||Reflect.ownKeys(options).some(key=>!allowed.includes(key))){
        throw serviceError('content.gistIdOnly')
      }
      return registerPublication({parentOrigin:options.parentOrigin,publication:createGistPublication(options.gistId,options.language)})
    },
    revoke(id,token){remove(authorize(id,token))},
    renew(id,token){authorize(id,token).heardAt=now()},
    async close(){if(closed)return;closed=true;clearInterval(timer);instances.clear();usedBytes=0;if(listening){await listening;server.closeAllConnections();await new Promise(resolve=>server.close(resolve))}}
  }
}
