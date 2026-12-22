import './test-sandbox.mjs'
import {createServer,get} from 'node:http'
import {mkdtemp,mkdir,readFile,writeFile,rm} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'
import {createHiCanvasService} from '../server/local-service.mjs'
import {runWebKitSuite} from './renderer-preview/webkit-suite.mjs'

const root=fileURLToPath(new URL('../',import.meta.url))
const listen=server=>new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
const close=async server=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve))}
const contentStatus=url=>new Promise((resolve,reject)=>{
  const target=new URL(url)
  get({hostname:'127.0.0.1',port:target.port,path:target.pathname,headers:{host:target.host}},res=>{res.resume();res.once('end',()=>resolve(res.statusCode))}).once('error',reject)
})
export async function runContentHostSmoke(){
  const output=join(root,'.scratch/content-host-smoke');await mkdir(output,{recursive:true})
  const runtime=await mkdtemp(join(output,'runtime-')),distDir=join(runtime,'dist');await mkdir(distDir)
  const targets=new Set()
  const script=createServer((req,res)=>{
    const target=new URL(req.url,'http://127.0.0.1')
    if(target.pathname==='/redirect'){
      const destination=target.searchParams.get('target')
      if(!targets.has(destination)){res.writeHead(403).end();return}
      res.writeHead(302,{location:destination}).end();return
    }
    res.setHeader('content-type','text/javascript');res.end('window.__thirdPartyLoaded=true')
  })
  const servers=[script],results=[]
  try{
    await build({absWorkingDir:root,entryPoints:['tools/content-host/probe.js'],bundle:true,format:'esm',outfile:join(distDir,'probe.js'),logLevel:'silent'})
    // Ready, to the suite runner, once the probe can be asked for.
    const page=['<meta charset="utf-8"><title>hiCanvas content security</title><pre id="result"></pre>',
      '<script type="module">import {runContentSecurity} from "/probe.js";window.runContentSecurity=runContentSecurity</script>',
      '<script>window.__HICANVAS_RENDERER_PREVIEW__={getState:()=>({ready:typeof window.runContentSecurity==="function"})}</script>']
    await writeFile(join(distDir,'index.html'),page.join(''))
    await listen(script)
    {
      const key='isolated'
      const service=createHiCanvasService({distDir,canvasDir:join(runtime,key,'canvas'),settingsDir:join(runtime,key,'settings')})
      servers.push(service);await listen(service)
      const assets=join(runtime,key,'canvas','assets');await mkdir(assets,{recursive:true})
      const directScript=`const attempt=fn=>{try{fn();return false}catch{return true}};parent.postMessage({type:'direct-security',window:attempt(()=>parent.document.body),storage:attempt(()=>parent.localStorage.length),domain:attempt(()=>{document.domain='localhost'})},new URL(document.URL).origin)`
      await writeFile(join(assets,'direct.html'),`<script>${directScript}</script>`)
      await writeFile(join(assets,'direct.svg'),`<svg xmlns="http://www.w3.org/2000/svg"><script><![CDATA[${directScript}]]></script></svg>`)
      // Every request to the write interface, with who the browser said it was and the answer given.
      const writes=[]
      service.prependListener('request',(req,res)=>{
        if(req.url==='/api/conversations/open')res.once('finish',()=>writes.push({method:req.method,origin:req.headers.origin??null,status:res.statusCode}))
      })
      const url=`http://127.0.0.1:${service.address().port}`,health=await(await fetch(url+'/api/health')).json()
      targets.add(url+'/')
      await writeFile(join(assets,'redirect.html'),`<script>parent.postMessage({type:'escape-started',kind:'resource-redirect'},${JSON.stringify(url)});setTimeout(()=>location.assign(${JSON.stringify(url+'/')}),100)<\/script>`)
      const result=join(output,key+'.json'),manifest=join(runtime,'manifest.json')
      const scriptUrl=`http://127.0.0.1:${script.address().port}/third-party.js`
      await writeFile(manifest,JSON.stringify({url,output,result,contentSecurityOnly:true,contentPort:health.contentHost.port,scriptUrl}))
      const code=await runWebKitSuite(manifest,{timeout:60000,late:'内容宿主浏览器门禁超时'})
      if(code!==0)throw new Error(`内容安全门禁失败(${code})：${result}`)
      const report=JSON.parse(await readFile(result,'utf8'))
      const evidence={...report.samples[0].content,blocked:report.blocked,runtime:report.runtime}
      // The pages of the instances ask from their own origins; a request they send without asking the server
      // first (no-cors) says "null" in WebKit. Nobody at all may get a write through.
      const acceptedWrites=writes.filter(write=>write.status<400).length
      const deniedWrites=writes.filter(write=>write.status>=400&&(write.origin==='null'||write.origin?.includes('.localhost:'))).length
      if(acceptedWrites!==0||deniedWrites<9)throw new Error('隔离内容对真实写接口的服务端拒绝计数不符：'+JSON.stringify(writes))
      for(const url of evidence.urls){
        if(await contentStatus(url)!==403)throw new Error('卸载后内容实例仍可读取')
        evidence.checks.push({name:'卸载后旧内容URL立即失效',pass:true})
      }
      await writeFile(result,JSON.stringify({...evidence,acceptedWrites,deniedWrites,writes},null,2)+'\n')
      results.push({checks:evidence.checks.length,acceptedWrites,deniedWrites})
    }
    console.log(JSON.stringify({contentSecurity:results,output}))
    return results
  }finally{
    for(const server of servers.reverse())await close(server)
    await rm(runtime,{recursive:true,force:true})
  }
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await runContentHostSmoke()
