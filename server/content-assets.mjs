import {contentBase,rewriteContentReferences} from './content-references.mjs'
import {open,realpath} from 'node:fs/promises'
import {constants} from 'node:fs'
import {join,relative,sep,extname} from 'node:path'
import {serviceError} from './words.mjs'

const virtual='http://cowart.local'
const types={'.html':'text/html; charset=utf-8','.htm':'text/html; charset=utf-8','.svg':'image/svg+xml','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.gif':'image/gif','.webp':'image/webp','.avif':'image/avif','.apng':'image/apng','.woff':'font/woff','.woff2':'font/woff2','.ttf':'font/ttf','.otf':'font/otf','.mp4':'video/mp4','.webm':'video/webm','.mp3':'audio/mpeg','.wav':'audio/wav','.ogg':'audio/ogg'}
export const contentAssetType=path=>types[extname(path).toLowerCase()]||'application/octet-stream'
export function sandboxActiveAsset(res,type) {
  res.setHeader('x-content-type-options','nosniff')
  if(/^(?:text\/html|image\/svg\+xml)(?:;|$)/i.test(type)){
    // Successful authored resources may be framed, but never inherit this
    // service's origin. Errors retain the canvas's frame-denial headers.
    res.removeHeader('x-frame-options')
    res.setHeader('content-security-policy','sandbox allow-scripts allow-forms allow-popups')
  }
}
// The board and the file of it an address names; null for an address of anything else.
function boardFile(value,base,parentOrigin) {
  let url
  try{url=new URL(value,base)}catch{return null}
  if(![virtual,'https://cowart.local',parentOrigin].includes(url.origin))return null
  let parts
  try{parts=url.pathname.split('/').slice(1).map(part=>decodeURIComponent(part))}catch{throw serviceError('content.pathInvalid',[],403)}
  const scoped=parts[0]==='c',id=scoped?parts[1]:'legacy',tail=scoped?parts.slice(2):parts
  if(!['assets','page-assets'].includes(tail[0]))return null
  if(parts.some(part=>!part||part==='.'||part==='..'||/[\\/\0]/.test(part)))throw serviceError('content.pathInvalid',[],403)
  return {path:url.pathname,id,tail,complete:tail.length===(tail[0]==='assets'?2:3)}
}
// Whether a path is where a board's file would be.
export const ofBoard=path=>/^\/(?:c\/[^/]+\/)?(?:assets|page-assets)\/./.test(path)
function localPath(value,base,parentOrigin,id) {
  const file=boardFile(value,base,parentOrigin)
  if(file&&(file.id!==id||!file.complete))throw serviceError('content.ownOnly',[],403)
  return file
}
export { localPath as localContentAssetPath }
// What a page on the board gets: any file of its own board, and of another board a picture whose address is written
// in full (in a page pasted from there; /page-assets/… names no board and is the first one's). The rest is not there.
function shownFile(value,base,parentOrigin,id) {
  let file
  try{file=boardFile(value,base,parentOrigin)}catch{return null}
  if(!file?.complete)return null
  return file.id===id||/^(?:https?:\/)?\//i.test(value)&&contentAssetType(file.path).startsWith('image/')?file:null
}
// The file of a board an address in a page names, there or not, and whether it is one the page gets (`shown`); null for
// an address of anything else. One written so that it can be no file has only its path.
export function namedFile(value,base,parentOrigin,id) {
  const shown=shownFile(value,base,parentOrigin,id)
  if(shown)return {...shown,shown:true}
  try{return boardFile(value,base,parentOrigin)}catch{return {path:new URL(value,base).pathname}}
}
// Opens a board's file; what leads out of the board is refused.
async function openFile(workspace,{id,tail}) {
  const {canvasDir}=await workspace.storageFor(id)
  const directory=tail[0]==='assets'?join(canvasDir,'assets'):join(canvasDir,'pages',encodeURIComponent(tail[1]),'assets')
  const base=await realpath(directory),target=await realpath(join(directory,tail.at(-1)))
  const root=await realpath(canvasDir),directoryDelta=relative(root,base)
  if(directoryDelta==='..'||directoryDelta.startsWith('..'+sep)||directoryDelta.startsWith(sep))throw serviceError('content.folderOutside',[],403)
  const delta=relative(base,target)
  if(!delta||delta.startsWith('..'+sep)||delta==='..'||delta.startsWith(sep))throw serviceError('content.fileOutside',[],403)
  const file=await open(target,constants.O_RDONLY|constants.O_NOFOLLOW),stat=await file.stat()
  if(stat.isFile())return {file,size:stat.size}
  await file.close()
  throw serviceError('content.fileTooLarge',[],413)
}
export { openFile as openContentAsset }
// This is a conservative literal-reference allowlist, not an HTML sanitizer.
// Missing/dynamic references are denied, never fetched or served by directory fallback.
function projectUrls(text,parentOrigin) {
  for(const origin of ['http://cowart.local','https://cowart.local',parentOrigin]) {
    text=text.replaceAll(origin+'/c/','/c/').replaceAll(origin+'/assets/','/assets/').replaceAll(origin+'/page-assets/','/page-assets/')
  }
  return text
}
// A page's own HTML and what it uses of the board, as it is now: a copy, whole in memory, that is all there or fails.
// `shown`: what it has when it is shown (shownFile), the addresses of pictures in its scripts too, and without what is
// missing (#859). `onDisk`: its pictures, sound, films and fonts stay there and are opened when they are asked for
// (`open`), counting towards no size; one that is not there has no `size`.
export function createContentAssets(workspace,{
  maxFileBytes=20*1024*1024,maxBytes=32*1024*1024,maxFiles=128,recursiveText=false,preserveUrls=false,shown=false,onDisk=false,
}={}) {
  return async (html,{parentOrigin,sourceUrl,conversationId='legacy'})=>{
    const source=sourceUrl?localPath(sourceUrl,virtual+'/',parentOrigin,conversationId):null
    if(sourceUrl&&!source)throw serviceError('content.sourceNotOwn',[],403)
    const path=source?.path||'/document.html',files=new Map(),queue=[],discovered=new Set()
    let size=Buffer.byteLength(html)
    const add=(value,base)=>{
      const ref=(shown?shownFile:localPath)(value,base,parentOrigin,conversationId)
      if(!ref||discovered.has(ref.path)||ref.path===path)return
      if(discovered.size>=maxFiles)throw serviceError('content.setTooLarge',[],413)
      discovered.add(ref.path);queue.push(ref)
    }
    const discover=(text,base,kind='html')=>{if(kind==='html')base=contentBase(text,base);rewriteContentReferences(text,(value,item)=>{
      if(item.tag==='base'||item.module&&!/^(?:[./]|[a-z][a-z\d+.-]*:)/i.test(value))return value
      add(value,base)
      return value
    },{modules:recursiveText,kind,pictures:shown})}
    discover(html,virtual+path)
    while(queue.length){
      if(files.size>=maxFiles||size>maxBytes)throw serviceError('content.setTooLarge',[],413)
      const ref=queue.shift(),openRef=()=>openFile(workspace,ref)
      const extension=extname(ref.path).toLowerCase(),type=contentAssetType(ref.path)
      const inMemory=!onDisk||/^(?:text\/|application\/json)/.test(type)||recursiveText&&extension==='.svg'
      let opened,bytes
      try{opened=await openRef()}catch(error){if(!shown||error.status===403)throw error}
      if(!inMemory){await opened?.file.close();files.set(ref.path,{type,open:openRef,size:opened?.size});continue}
      if(!opened)continue
      try{
        if(opened.size>maxFileBytes||size+opened.size>maxBytes)throw serviceError('content.fileTooLarge',[],413)
        const buffer=Buffer.alloc(opened.size+1)
        let length=0
        while(length<buffer.length){const {bytesRead}=await opened.file.read(buffer,length,buffer.length-length,length);if(!bytesRead)break;length+=bytesRead}
        if(length!==opened.size)throw serviceError('content.changedWhileReading',[],409)
        bytes=buffer.subarray(0,length)
      }finally{await opened.file.close()}
      size+=bytes.length
      if(extension==='.css'||recursiveText&&['.js','.mjs','.html','.htm','.svg'].includes(extension)){
        const text=bytes.toString('utf8');files.set(ref.path,{bytes,type});discover(text,virtual+ref.path,extension==='.css'?'css':['.js','.mjs'].includes(extension)?'javascript':'html')
        bytes=Buffer.from(preserveUrls?text:projectUrls(text,parentOrigin))
      }
      files.set(ref.path,{bytes,type})
    }
    if(size>maxBytes)throw serviceError('content.setTooLarge',[],413)
    files.set(path,{bytes:Buffer.from(preserveUrls?html:projectUrls(html,parentOrigin)),type:'text/html; charset=utf-8'})
    return {path,files}
  }
}
