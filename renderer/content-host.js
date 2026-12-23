// Shared loading interface for generated content. Storage URLs and HTML stay unchanged.
import {bindContentChannel,isolatedContentSandbox,embedRelayUrl} from '../content-channel/index.js'
import {normalizeGistId} from '../model/index.js'
import { renderError, renderFault } from './words.js'
const startupByFetcher=new WeakMap()
function readStartup(fetcher){
  // A mount's cancellation must not cancel other mounts' page-wide startup.
  if(!startupByFetcher.has(fetcher))startupByFetcher.set(fetcher,askStartup(fetcher))
  return startupByFetcher.get(fetcher)
}
async function askStartup(fetcher){
  const health=await fetcher('/api/health',{credentials:'same-origin',mode:'same-origin',redirect:'error',signal:AbortSignal.timeout(15000)})
  if(!health.ok)throw renderError('content.hostUnknown')
  const startup=await health.json()
  if(!Number.isInteger(startup.contentHost?.port)||startup.contentHost.port<1||startup.contentHost.port>65535)throw renderError('content.hostNotReady')
  return startup
}
// The address a player's frame is to show (#781): a page of the content host's own that frames it, or the
// player's address itself where there is no host to ask, as before. The host is asked afresh each time:
// its port is new whenever the service starts again, and nothing would tell the frame the old one is dead.
export async function embedRelayFrame(source,{fetcher=globalThis.fetch}={}) {
  try { return embedRelayUrl(source,(await askStartup(fetcher)).contentHost.port)??source }
  catch { return source }
}
export async function loadGeneratedFrame(html,{sourceUrl,conversationId,directUrl,originalHtml,signal,fetcher=globalThis.fetch}={}) {
  await readStartup(fetcher)
  signal?.throwIfAborted()
  if(originalHtml!==undefined)html=originalHtml
  if(directUrl){
    if(!/^data:text\/html(?:;[^,]*)?,/i.test(directUrl))throw renderFault('content-host', 'The inline page address is not valid.')
    html=await(await fetcher(directUrl,{signal})).text()
  }
  const sourcePath=sourceUrl&&new URL(sourceUrl,'http://cowart.local').pathname
  conversationId ||= sourcePath?.match(/^\/c\/([^/]+)\//)?.[1] || (sourcePath?'legacy':new URLSearchParams(globalThis.location?.search).get('conversation')) || 'legacy'
  return loadFrame({html,sourceUrl,conversationId},{signal,fetcher})
}
// `language`: the 界面语言 the Gist page's own words are in (loading, failed), as the board's at the
// time it is loaded (#571); without one, 简体中文.
export async function loadGistFrame(value,{signal,fetcher=globalThis.fetch,onInvalidated,language}={}){
  const gistId=normalizeGistId(value)
  if(!gistId)throw renderFault('content-host', 'The Gist ID is not valid.')
  return loadFrame({kind:'gist',gistId},{signal,fetcher,kind:'gist',onInvalidated,language})
}
async function loadFrame(body,{signal,fetcher,kind='generated',onInvalidated,language}){
  const startup=await readStartup(fetcher)
  signal?.throwIfAborted()
  const endpoint='/api/content-host/instances'
  async function request(method,body,keepalive=false){
    const headers={'content-type':'application/json','x-hicanvas-client':'1',...language&&{'x-hicanvas-language':language}}
    // 'cors', not 'same-origin', as the canvas's other writes: under the page's no-referrer, system WebKit
    // sends a 'same-origin' POST with Origin: null, which the service refuses as not from this page (#654).
    // The endpoint is this page's own path and redirects are errors, so it still goes nowhere else.
    const response=await fetcher(endpoint,{method,credentials:'same-origin',mode:'cors',redirect:'error',headers,
      body:JSON.stringify(body),keepalive,signal:keepalive?undefined:AbortSignal.timeout(15000)})
    if(!response.ok)throw renderError('content.requestFailed',[response.status])
    return response.json()
  }
  // Complete registration even if the mount is cancelled, so its capability can be revoked.
  const instance=await request('POST',body)
  let disposed=false,disposal
  let timer,channel,boundIframe
  const release=()=>{
    if(disposed)return disposal
    disposed=true;clearInterval(timer)
    channel?.dispose()
    globalThis.removeEventListener?.('pagehide',release)
    return disposal=request('DELETE',{id:instance.id,revokeToken:instance.revokeToken},true).catch(()=>{})
  }
  let sandbox
  try{
    if(kind==='gist'){
      const url=new URL(instance.url)
      if(!/^[a-f0-9]{48}$/.test(instance.id)||!/^[a-f0-9]{48}$/.test(instance.revokeToken)||url.hostname!==instance.id+'.localhost'||url.pathname!=='/gist.html'
        ||url.search||url.hash||!Number.isSafeInteger(instance.leaseMs)||instance.leaseMs<=0){
        throw renderFault('content-host','The content host gave an instance that is not valid.')
      }
    }
    sandbox=isolatedContentSandbox(instance.url,{port:startup.contentHost.port,parentOrigin:globalThis.location?.origin,kind})
  }catch(error){await release();throw kind==='gist'?renderFault('content-host','The content host address is not valid.',error):error}
  const invalidate=()=>{
    if(disposed)return
    const pending=release()
    onInvalidated?.(renderError('content.invalidatedReload'))
    return pending
  }
  timer=setInterval(()=>{void request('PUT',{id:instance.id,revokeToken:instance.revokeToken}).catch(invalidate)},Math.max(1000,instance.leaseMs/2))
  globalThis.addEventListener?.('pagehide',release,{once:true})
  if(signal?.aborted){release();signal.throwIfAborted()}
  const frame={attributes:{src:instance.url,sandbox},dispose:release,
    get disposed(){return disposed},
  }
  if(kind==='generated')frame.bind=(iframe,options={})=>{
      if(disposed)throw renderError('content.invalidated')
      if(boundIframe!==iframe){channel?.dispose();boundIframe=iframe;channel=bindContentChannel(iframe,{url:instance.url,instanceId:instance.id,...options})}
      return channel
  }
  return frame
}
