import {prepareOfflineSlides} from './slides-export.mjs'
import {createContentHost} from './content-host.mjs'
import {createContentAssets} from './content-assets.mjs'
import {jsonBody} from './local-request.mjs'
import {sendJson} from './protocol.mjs'
import {requestLanguage,serviceError} from './words.mjs'
import {pageLanguageOf} from './page-language.mjs'

const done=act=>{try{act();return true}catch(error){if(error.status!==403)throw error;return false}}

// Called only after the main service's unchanged read AND client guards.
export function createContentRoutes(workspace) {
  const host=createContentHost({prepare:createContentAssets(workspace,{shown:true,onDisk:true,maxFiles:1000})})
  const pageLanguage=pageLanguageOf(workspace)
  return {
    info:()=>host.info(),
    close:()=>host.close(),
    async handle(req,res){
      const body=await jsonBody(req)
      if(new URL(req.url,'http://localhost').pathname==='/api/content-host/slides-export'){
        if(req.method!=='POST')throw serviceError('request.methodUnsupported',[],405)
        return sendJson(res,200,await prepareOfflineSlides(workspace,{...body,parentOrigin:`http://${req.headers.host}`}))
      }
      if(req.method==='POST'){
        const parentOrigin=`http://${req.headers.host}`
        if(Object.hasOwn(body,'kind')){
          if(body.kind!=='gist'||Object.keys(body).some(key=>!['kind','gistId'].includes(key)))throw serviceError('content.gistFields')
          return sendJson(res,201,await host.registerGist({gistId:body.gistId,parentOrigin,language:requestLanguage(req)}))
        }
        return sendJson(res,201,await host.register({...body,parentOrigin,language:pageLanguage.last()}))
      }
      // A page speaks for all its frames at once, `instances` being each one's id and token: that they are still
      // shown (PUT), or no longer (DELETE). The answer names those the host does not have for it (`gone`).
      const act={PUT:host.renew,DELETE:host.revoke}[req.method]
      if(act)return sendJson(res,200,{gone:Object.entries(body.instances||{}).filter(([id,token])=>!done(()=>act(id,token))).map(([id])=>id)})
      throw serviceError('request.methodUnsupported',[],405)
    }
  }
}
