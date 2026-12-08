import { BookmarkError } from './bookmark-address.mjs'
import { createBookmarkFetcher } from './bookmark-fetch.mjs'
import { sendJson } from './protocol.mjs'
import { requestLanguage, serviceWords } from './words.mjs'

function body(req,signal) {
  if (!/^application\/json(?:\s*;\s*charset=utf-8)?\s*$/i.test(req.headers['content-type'] || '')) throw new BookmarkError('unsupported_request_type',415)
  const length=req.headers['content-length']
  if (length !== undefined && (!/^\d+$/.test(length) || Number(length)>12*1024)) throw new BookmarkError('request_too_large',413)
  return new Promise((resolve,reject)=>{
    const chunks=[]
    let bytes=0, ended=false
    const finish=(error,value)=>{
      if(ended)return
      ended=true;clearTimeout(timer)
      req.removeListener('data',data);req.removeListener('end',end);req.removeListener('error',errorEvent)
      signal.removeEventListener('abort',abort)
      if(error)reject(error);else resolve(value)
    }
    const data=chunk=>{
      bytes+=chunk.length
      if(bytes>12*1024)finish(new BookmarkError('request_too_large',413))
      else chunks.push(chunk)
    }
    const end=()=>{
      try {
        const value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)))
        if(!value || typeof value!=='object' || Array.isArray(value) || Object.keys(value).length!==1 || !Object.hasOwn(value,'url')) throw new Error()
        finish(null,value.url)
      }catch{finish(new BookmarkError('invalid_request',400))}
    }
    const errorEvent=()=>finish(new BookmarkError('invalid_request',400))
    const abort=()=>finish(new BookmarkError('metadata_cancelled',499))
    const timer=setTimeout(()=>finish(new BookmarkError('metadata_timeout',504)),5000)
    req.on('data',data);req.once('end',end);req.once('error',errorEvent)
    signal.addEventListener('abort',abort,{once:true})
    if(signal.aborted)abort()
  })
}

// Parent middleware has already enforced BOTH local-read and client gates.
export function createBookmarkRoutes(options) {
  const fetcher=createBookmarkFetcher(options)
  const active=new Set()
  return {
    close(){for(const controller of active)controller.abort();fetcher.close()},
    async handle(req,res,{preview=false}={}){
      const controller=new AbortController()
      const disconnected=()=>{if(!res.writableEnded)controller.abort()}
      req.once('aborted',disconnected);res.once('close',disconnected)
      active.add(controller)
      res.setHeader('cache-control','no-store')
      try {
        if(req.method!=='POST')throw new BookmarkError('invalid_request',405)
        const url=await body(req,controller.signal)
        const result=await fetcher[preview?'preview':'fetch'](url,{signal:controller.signal})
        if(!controller.signal.aborted && !res.destroyed)sendJson(res,200,result)
      }catch(error){
        if(controller.signal.aborted || res.destroyed || error?.code==='metadata_cancelled')return res.destroy()
        const known=error instanceof BookmarkError && Object.hasOwn(serviceWords('zh-cn').bookmark,error.code)
        const code=known?error.code:'upstream_failed'
        const status=known?error.status:502
        if(status===429 || status===503)res.setHeader('retry-after',status===429?'60':'1')
        // Do not drain an unbounded slow/oversized body to keep a connection.
        res.setHeader('connection','close')
        res.once('finish',()=>{if(!req.complete)req.destroy()})
        // Its code stays; what it says is in the language the request asks in (words.mjs).
        sendJson(res,status,{error:{code,message:serviceWords(requestLanguage(req)).bookmark[code]}})
      }finally{
        req.removeListener('aborted',disconnected);res.removeListener('close',disconnected)
        active.delete(controller)
      }
    },
  }
}
