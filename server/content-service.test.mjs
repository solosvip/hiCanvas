import '../tools/test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,writeFile,rm,symlink} from 'node:fs/promises'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHiCanvasService} from './local-service.mjs'
import {PLACES_SCRIPT} from '../content-channel/index.js'
import http from 'node:http'
const contentGet=url=>new Promise((resolve,reject)=>{
  const u=new URL(url);http.get({hostname:'127.0.0.1',port:u.port,path:u.pathname,headers:{host:u.host},agent:false},res=>{const chunks=[];res.on('data',x=>chunks.push(x));res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,text:Buffer.concat(chunks).toString()}))}).on('error',reject)
})
async function setup(t){
  const scratch=fileURLToPath(new URL('../.scratch/',import.meta.url));await mkdir(scratch,{recursive:true})
  const root=await mkdtemp(join(scratch,'content-host-')),distDir=join(root,'dist'),canvasDir=join(root,'canvas')
  await mkdir(distDir);await writeFile(join(distDir,'index.html'),'<h1>host</h1>')
  const service=createHiCanvasService({distDir,canvasDir,settingsDir:join(root,'settings')})
  await new Promise(resolve=>service.listen(0,'127.0.0.1',resolve))
  t.after(async()=>{service.closeAllConnections();await new Promise(resolve=>service.close(resolve));await rm(root,{recursive:true,force:true})})
  const base=`http://127.0.0.1:${service.address().port}`
  async function api(path,method='GET',body,headers={}){
    const response=await fetch(base+path,{method,headers:{'x-hicanvas-client':'1','content-type':'application/json',...headers},body:body===undefined?undefined:JSON.stringify(body)})
    return {status:response.status,body:await response.json()}
  }
  return {root,canvasDir,base,api,service}
}
test('启动信息始终提供内容宿主运行时端口，只有父来源可登记和撤销',async t=>{
  const on=await setup(t),health=(await on.api('/api/health')).body
  assert.ok(Number.isInteger(health.contentHost.port))
  assert.equal('enabled' in health.contentHost,false)
  const denied=await on.api('/api/content-host/instances','POST',{html:'x'},{origin:'http://attacker.localhost:1'})
  assert.equal(denied.status,403)
  const created=await on.api('/api/content-host/instances','POST',{html:'<h1>x</h1>'})
  assert.equal(created.status,201)
  const html=(await contentGet(created.body.url)).text
  assert.ok(html.startsWith(PLACES_SCRIPT+'<script type="module" src="/.hicanvas-channel/'))
  assert.ok(html.endsWith('<h1 data-hicanvas-at=0 >x</h1>'))
  // A page speaks for all its frames at once: what the host does not have for it is named, and a wrong token undoes nothing.
  const tell=(method,instances)=>on.api('/api/content-host/instances',method,{instances})
  const {id,revokeToken}=created.body,stranger='c'.repeat(48)
  assert.deepEqual((await tell('PUT',{[id]:revokeToken,[stranger]:revokeToken})).body,{gone:[stranger]})
  assert.deepEqual((await tell('DELETE',{[id]:'wrong'})).body,{gone:[id]})
  assert.equal((await contentGet(created.body.url)).status,200)
  assert.deepEqual(await tell('DELETE',{[id]:revokeToken}),{status:200,body:{gone:[]}})
  assert.equal((await contentGet(created.body.url)).status,403)
})

test('Gist HTTP只接固定发布参数，不把坏kind或额外能力降级成生成HTML',async t=>{
  const on=await setup(t)
  const created=await on.api('/api/content-host/instances','POST',{kind:'gist',gistId:'ABC012'})
  assert.equal(created.status,201)
  const page=await contentGet(created.body.url)
  assert.match(page.text,/https:\/\/gist.github.com\/abc012.js/)
  assert.match(page.headers['content-security-policy'],/frame-ancestors http:\/\/127.0.0.1:\d+$/)
  assert.doesNotMatch(page.text,/hicanvas-channel|edit-source/)
  for(const [key,value] of Object.entries({html:'<script>bad()</script>',scriptUrl:'https://evil.invalid/x',csp:'default-src *',sandbox:'allow-popups',parentOrigin:on.base,sourceUrl:'/assets/a.html',conversationId:'another',extra:1})){
    assert.equal((await on.api('/api/content-host/instances','POST',{kind:'gist',gistId:'abc012',[key]:value})).status,400,key)
  }
  for(const body of [{kind:'unknown',html:'fallback'},{kind:null,html:'fallback'},{kind:'gist',gistId:'abc012.js'},{kind:'gist',gistId:'abc012\n'},{kind:'gist'}])assert.equal((await on.api('/api/content-host/instances','POST',body)).status,400,JSON.stringify(body))
  assert.equal((await on.api('/api/content-host/instances','POST',{kind:'gist',gistId:'abc012'},{origin:'http://attacker.localhost:1'})).status,403)
  const instances={[created.body.id]:created.body.revokeToken}
  for(const method of ['PUT','DELETE'])assert.deepEqual((await on.api('/api/content-host/instances',method,{instances})).body,{gone:[]})
  assert.equal((await contentGet(created.body.url)).status,403)
})
test('仅发布本页授权素材及其CSS依赖，禁止越画板、路径和符号链接，直接HTML与SVG带沙箱',async t=>{
  const {root,canvasDir,api,base}=await setup(t)
  const {conversation}= (await api('/api/conversations/open','POST',{title:'synthetic'})).body
  const id=conversation.id,dir=join(canvasDir,'conversations',id,'assets'),prefix=`/c/${id}/assets/`
  await mkdir(dir,{recursive:true})
  for(const [name,text] of [['page.html','<h1>page</h1>'],['icon.svg','<svg xmlns="http://www.w3.org/2000/svg"/>'],['sheet.css','div{background:url("icon.svg")}'],['hidden.txt','not authorized']])await writeFile(join(dir,name),text)
  await writeFile(join(root,'private.txt'),'never published');await symlink(join(root,'private.txt'),join(dir,'escape.png'))
  const created=await api('/api/content-host/instances','POST',{html:'<link rel="stylesheet" href="sheet.css"><h1>x</h1>',sourceUrl:prefix+'page.html',conversationId:id})
  assert.equal(created.status,201)
  for(const name of ['sheet.css','icon.svg'])assert.equal((await contentGet(new URL(prefix+name,created.body.url))).status,200,name)
  assert.equal((await contentGet(new URL(prefix+'hidden.txt',created.body.url))).status,404)
  assert.equal((await api('/api/content-host/instances','POST',{html:'<img src="escape.png">',sourceUrl:prefix+'page.html',conversationId:id})).status,403)
  assert.equal((await api('/api/content-host/instances','POST',{html:'x',sourceUrl:'/c/another/assets/p.html',conversationId:id})).status,403)
  for(const name of ['page.html','icon.svg']){
    const response=await fetch(base+prefix+name)
    assert.equal(response.status,200)
    assert.match(response.headers.get('content-security-policy'),/sandbox/)
    assert.doesNotMatch(response.headers.get('content-security-policy'),/allow-same-origin/)
  }
})

test('关闭主服务同时停止内容端口',async t=>{
  const {service,api}=await setup(t)
  const created=await api('/api/content-host/instances','POST',{html:'<h1>close</h1>'})
  assert.equal((await contentGet(created.body.url)).status,200)
  service.closeAllConnections();await new Promise(resolve=>service.close(resolve))
  // A fresh TCP probe proves the listener stopped; a reused keep-alive socket
  // can instead report ECONNRESET while shutdown is correctly closing it.
  await assert.rejects(contentGet(created.body.url),e=>e.code==='ECONNREFUSED')
})

test('离线准备接口仅接受父客户端，不给子来源读取资源',async t=>{
  const payload={pages:[{html:'<p>合成离线页</p>'}]}
  const on=await setup(t)
  for(const headers of [{origin:'http://attacker.localhost:1'},{'x-hicanvas-client':'0'}])assert.equal((await on.api('/api/content-host/slides-export','POST',payload,headers)).status,403)
  const result=await on.api('/api/content-host/slides-export','POST',payload)
  assert.equal(result.status,200);assert.ok(result.body.pages[0].endsWith(payload.pages[0].html));assert.deepEqual(result.body.externalResources,[])
})


test('画板首页与静态入口禁止被嵌入，不能靠子页导航取得画板身份',async t=>{
  const {base}=await setup(t)
  for(const path of ['/','/index.html']){
    const response=await fetch(base+path)
    assert.equal(response.status,200)
    assert.equal(response.headers.get('x-frame-options'),'DENY')
    assert.equal(response.headers.get('content-security-policy'),"frame-ancestors 'none'")
  }
})
