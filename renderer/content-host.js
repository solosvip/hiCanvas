// Shared loading interface for generated content. Storage URLs and HTML stay unchanged.
import {bindContentChannel,isolatedContentSandbox,embedRelayUrl} from '../content-channel/index.js'
import {normalizeGistId} from '../model/index.js'
import { renderError, renderFault } from './words.js'
import { createContentLease } from './content-lease.js'
import { serviceAway } from './content-turns.js'
const startupByFetcher=new WeakMap(),leaseByFetcher=new WeakMap()
function readStartup(fetcher){
  // A mount's cancellation must not cancel other mounts' page-wide startup. What failed is asked again next time.
  if(!startupByFetcher.has(fetcher)){
    const asked=askStartup(fetcher)
    startupByFetcher.set(fetcher,asked)
    asked.catch(()=>{if(startupByFetcher.get(fetcher)===asked)startupByFetcher.delete(fetcher)})
  }
  return startupByFetcher.get(fetcher)
}
// Why the host did not give what was asked for, in words for the board; `again` is set where asking later may do
// (content-turns.js): the host is busy, full, or the service is away.
function refused(status){
  if(status===507)return renderError('content.full',[],{again:'full'})
  if(status===413)return renderError('content.tooLarge')
  if([502,503,504].includes(status))return serviceAway()
  return renderError('content.failed',[],{again:[409,429].includes(status)?'busy':undefined})
}
async function askStartup(fetcher){
  const health=await fetcher('/api/health',{credentials:'same-origin',mode:'same-origin',redirect:'error',signal:AbortSignal.timeout(15000)})
    .catch(error=>{throw serviceAway(error)})
  if(!health.ok)throw serviceAway()
  const startup=await health.json()
  if(!Number.isInteger(startup.contentHost?.port)||startup.contentHost.port<1||startup.contentHost.port>65535)throw serviceAway()
  return startup
}
// The address a player's frame is to show (#781): a page of the content host's own that frames it, or the
// player's address itself where there is no host to ask, as before. The host is asked afresh each time:
// its port is new whenever the service starts again, and nothing would tell the frame the old one is dead.
export async function embedRelayFrame(source,{fetcher=globalThis.fetch}={}) {
  try { return embedRelayUrl(source,(await askStartup(fetcher)).contentHost.port)??source }
  catch { return source }
}
// `forExport`: a film whose frames are drawn one by one from it (server/content-host.mjs).
export async function loadGeneratedFrame(html,{sourceUrl,conversationId,directUrl,forExport,signal,fetcher=globalThis.fetch,onInvalidated}={}) {
  await readStartup(fetcher)
  signal?.throwIfAborted()
  if(directUrl){
    if(!/^data:text\/html(?:;[^,]*)?,/i.test(directUrl))throw renderFault('content-host', 'The inline page address is not valid.')
    html=await(await fetcher(directUrl,{signal})).text()
  }
  const sourcePath=sourceUrl&&new URL(sourceUrl,'http://cowart.local').pathname
  conversationId ||= sourcePath?.match(/^\/c\/([^/]+)\//)?.[1] || (sourcePath?'legacy':new URLSearchParams(globalThis.location?.search).get('conversation')) || 'legacy'
  return loadFrame({html,sourceUrl,conversationId,forExport},{signal,fetcher,onInvalidated})
}
// `language`: the 界面语言 the Gist page's own words are in (loading, failed), as the board's at the
// time it is loaded (#571); without one, 简体中文.
export async function loadGistFrame(value,{signal,fetcher=globalThis.fetch,onInvalidated,language}={}){
  const gistId=normalizeGistId(value)
  if(!gistId)throw renderFault('content-host', 'The Gist ID is not valid.')
  return loadFrame({kind:'gist',gistId},{signal,fetcher,kind:'gist',onInvalidated,language})
}
async function ask(fetcher,method,body,{language,last=false}={}){
  const headers={'content-type':'application/json','x-hicanvas-client':'1',...language&&{'x-hicanvas-language':language}}
  // 'cors', not 'same-origin', as the canvas's other writes: under the page's no-referrer, system WebKit
  // sends a 'same-origin' POST with Origin: null, which the service refuses as not from this page (#654).
  // The endpoint is this page's own path and redirects are errors, so it still goes nowhere else.
  const response=await fetcher('/api/content-host/instances',{method,credentials:'same-origin',mode:'cors',redirect:'error',headers,
    body:JSON.stringify(body),keepalive:last,signal:last?undefined:AbortSignal.timeout(15000)}).catch(error=>{throw serviceAway(error)})
  if(!response.ok)throw refused(response.status)
  return response.json()
}
function leaseOf(fetcher){
  if(!leaseByFetcher.has(fetcher))leaseByFetcher.set(fetcher,createContentLease((method,body,last)=>ask(fetcher,method,body,{last})))
  return leaseByFetcher.get(fetcher)
}
// `onInvalidated`: the host no longer has it (content-lease.js); it still works until it is disposed of.
async function loadFrame(body,{signal,fetcher,kind='generated',onInvalidated,language}){
  let startup=await readStartup(fetcher)
  signal?.throwIfAborted()
  // Complete registration even if the mount is cancelled, so its capability can be revoked.
  const instance=await ask(fetcher,'POST',body,{language})
  const lease=leaseOf(fetcher)
  let disposed=false,gone=false,disposal,channel,boundIframe
  const release=()=>{
    if(disposed)return disposal
    disposed=true
    channel?.dispose()
    return disposal=lease.release(instance,gone)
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
    // The service was started again since it was asked: its content host is at another port now.
    if(!String(instance.url).includes(`.localhost:${startup.contentHost.port}/`)){startupByFetcher.delete(fetcher);startup=await readStartup(fetcher)}
    sandbox=isolatedContentSandbox(instance.url,{port:startup.contentHost.port,parentOrigin:globalThis.location?.origin,kind})
  }catch(error){await release();throw kind==='gist'?renderFault('content-host','The content host address is not valid.',error):error}
  if(signal?.aborted){release();signal.throwIfAborted()}
  lease.keep(instance,()=>{gone=true;onInvalidated?.()})
  const frame={attributes:{src:instance.url,sandbox},dispose:release,
    get disposed(){return disposed},
  }
  if(kind==='generated')frame.bind=(iframe,options={})=>{
      if(disposed)throw renderFault('content-host','This frame was let go of.')
      if(boundIframe!==iframe){channel?.dispose();boundIframe=iframe;channel=bindContentChannel(iframe,{url:instance.url,instanceId:instance.id,...options})}
      return channel
  }
  return frame
}
