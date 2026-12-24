import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import * as renderer from '../renderer/index.js'
import { describeRender } from '../renderer/words.js'

const badHostAddress = { code: 'content-host', detail: /^The content host address is not/ }
const badGistId = { code: 'content-host', detail: /^The Gist ID is not valid\./ }
const {loadGeneratedFrame}=renderer

globalThis.location={origin:'http://127.0.0.1:43300',search:''}
const instance={id:'a'.repeat(48),url:`http://${'a'.repeat(48)}.localhost:12345/document.html`,revokeToken:'b'.repeat(48),leaseMs:1800000}
function transport({afterPost,invalid=false,gist=false,override={}}={}){
  const calls=[]
  return {calls,async fetcher(url,options={}){
    calls.push({url,...options})
    if(url==='/api/health')return Response.json({contentHost:{port:12345}})
    if(url.startsWith('data:'))return new Response('<h1>decoded</h1>')
    if(options.method==='POST'){afterPost?.();return Response.json({...instance,...gist?{url:instance.url.replace('/document.html','/gist.html')}:{},...invalid?{url:'http://parent.invalid/document.html'}:{},...override})}
    return Response.json({gone:[]})
  }}
}
test('Gist 登记时带上当时的界面语言，服务按它写页面上的字；没给语言时不带（#571）',async()=>{
  const english=transport({gist:true}),frame=await renderer.loadGistFrame('abc012',{fetcher:english.fetcher,language:'en'})
  await frame.dispose()
  const asked=english.calls.filter(call=>['POST','DELETE'].includes(call.method)).map(call=>call.headers['x-hicanvas-language'])
  assert.deepEqual(asked,['en',undefined])
  const plain=transport({gist:true}),other=await renderer.loadGistFrame('abc012',{fetcher:plain.fetcher})
  await other.dispose()
  assert.equal(plain.calls.some(call=>call.headers&&'x-hicanvas-language' in call.headers),false)
})
test('Gist加载器只发送kind和ID，复用租约释放且不暴露通道绑定',async()=>{
  const on=transport({gist:true}),frame=await renderer.loadGistFrame('ABC012',{fetcher:on.fetcher})
  assert.deepEqual(JSON.parse(on.calls.find(call=>call.method==='POST').body),{kind:'gist',gistId:'abc012'})
  assert.deepEqual(frame.attributes,{src:instance.url.replace('/document.html','/gist.html'),sandbox:'allow-scripts allow-same-origin'})
  for(const name of ['bind','channel','edit','play','capture'])assert.equal(name in frame,false,name)
  await Promise.all([frame.dispose(),frame.dispose()])
  assert.equal(frame.disposed,true)
  assert.equal(on.calls.filter(call=>call.method==='DELETE').length,1)
})
test('Gist拒绝损坏/错代次/错来源发布描述并撤销，不泄露底层URL错误',async()=>{
  for(const override of [
    {url:'not-a-url'},{url:instance.url},{url:instance.url.replace('/document.html','/gist.html?extra=1')},
    {url:instance.url.replace('/document.html','/gist.html#fragment')},{id:'c'.repeat(48)},
    {revokeToken:'wrong'},{leaseMs:0},{leaseMs:1.5},{leaseMs:'1800000'},
  ]){
    const on=transport({gist:true,override})
    await assert.rejects(renderer.loadGistFrame('abc012',{fetcher:on.fetcher}),badHostAddress)
    assert.equal(on.calls.filter(call=>call.method==='DELETE').length,1)
  }
})
test('Gist坏ID在请求前拒绝；登记取消后迟到实例撤销且不挂载',async()=>{
  const invalid=transport({gist:true})
  for(const id of ['abc.js','abc\n','a'.repeat(65),null])await assert.rejects(renderer.loadGistFrame(id,{fetcher:invalid.fetcher}),badGistId)
  assert.equal(invalid.calls.length,0)
  const abort=new AbortController(),cancelled=transport({gist:true,afterPost:()=>abort.abort()})
  await assert.rejects(renderer.loadGistFrame('abc012',{signal:abort.signal,fetcher:cancelled.fetcher}),{name:'AbortError'})
  assert.equal(cancelled.calls.filter(call=>call.method==='DELETE').length,1)
})

test('生成网页只用内容实例，data URL解码后登记且卸载只撤销一次',async()=>{
  const on=transport(),frame=await loadGeneratedFrame(null,{directUrl:'data:text/html,hello',fetcher:on.fetcher})
  assert.equal(frame.disposed,false)
  assert.deepEqual(frame.attributes,{src:instance.url,sandbox:'allow-forms allow-popups allow-scripts allow-same-origin'})
  const registered=JSON.parse(on.calls.find(call=>call.method==='POST').body)
  assert.equal(registered.html,'<h1>decoded</h1>')
  await Promise.all([frame.dispose(),frame.dispose()])
  assert.equal(frame.disposed,true)
  assert.throws(()=>frame.bind({}),{code:'content-host'})
  assert.equal(on.calls.filter(call=>call.method==='DELETE').length,1)
})
// 页面是 no-referrer：'same-origin' 模式的写请求在系统 WebKit 里带 Origin: null，服务当外来请求拒掉，内容页一个都出不来（#654）。
test('登记和撤销内容实例按 cors 模式发到本页自己的地址，带同源凭据、不跟重定向，系统 WebKit 里也带得上本页来源（#654）',async()=>{
  const loaders=[[false,fetcher=>loadGeneratedFrame('<h1>x</h1>',{fetcher})],[true,fetcher=>renderer.loadGistFrame('abc012',{fetcher})]]
  for(const [gist,load] of loaders){
    const on=transport({gist}),frame=await load(on.fetcher)
    await frame.dispose()
    const writes=on.calls.filter(call=>call.method!==undefined&&call.method!=='GET')
    assert.deepEqual(writes.map(call=>call.method),['POST','DELETE'])
    for(const call of writes){
      assert.equal(call.url,'/api/content-host/instances')
      assert.deepEqual([call.mode,call.credentials,call.redirect],['cors','same-origin','error'])
    }
  }
})
test('同页并发挂载共用启动信息，取消一个挂载不取消其余挂载的启动请求',async t=>{
  const original=transport(),abort=new AbortController()
  const continuations=[],healthSignals=[]
  const fetcher=async(url,options={})=>{
    if(url==='/api/health'){
      healthSignals.push(options.signal)
      await new Promise(resolve=>{continuations.push(resolve)})
    }
    return original.fetcher(url,options)
  }
  const cancelled=loadGeneratedFrame('cancelled',{fetcher,signal:abort.signal})
  const active=loadGeneratedFrame('active',{fetcher})
  abort.abort()
  for(const resume of continuations)resume()
  await assert.rejects(cancelled,{name:'AbortError'})
  const frame=await active
  t.after(()=>frame.dispose())
  for(const healthSignal of healthSignals)assert.notEqual(healthSignal,abort.signal)
  assert.equal(original.calls.filter(call=>call.url==='/api/health').length,1)
  assert.equal(original.calls.filter(call=>call.method==='POST').length,1)
  await frame.dispose()
})
test('异步登记期间卸载仍回收实例；拒绝错误宿主时也撤销已获得的能力',async()=>{
  const abort=new AbortController(),cancelled=transport({afterPost:()=>abort.abort()})
  await assert.rejects(loadGeneratedFrame('html',{fetcher:cancelled.fetcher,signal:abort.signal}),{name:'AbortError'})
  assert.equal(cancelled.calls.filter(call=>call.method==='DELETE').length,1)
  const invalid=transport({invalid:true})
  await assert.rejects(loadGeneratedFrame('html',{fetcher:invalid.fetcher}),badHostAddress)
  assert.equal(invalid.calls.filter(call=>call.method==='DELETE').length,1)
})
test('旧全局素材来源不跟随当前画板参数',async t=>{
  const oldLocation=globalThis.location;globalThis.location={...oldLocation,search:'?conversation=another-board'}
  t.after(()=>{globalThis.location=oldLocation})
  const legacy=transport(),frame=await loadGeneratedFrame('html',{sourceUrl:'/assets/page.html',fetcher:legacy.fetcher})
  t.after(()=>frame.dispose())
  assert.equal(JSON.parse(legacy.calls.find(call=>call.method==='POST').body).conversationId,'legacy')
  await frame.dispose()
})

test('网页照原文登记，图片地址留给内容宿主；只有导出影片时说明要逐格画（#859）',async()=>{
  const html='<img src="/c/synthetic/assets/a.png">'
  for(const [options,forExport] of [[{},undefined],[{forExport:true},true]]){
    const on=transport(),frame=await loadGeneratedFrame(html,{...options,fetcher:on.fetcher})
    const body=JSON.parse(on.calls.find(call=>call.method==='POST').body)
    assert.deepEqual([body.html,body.forExport],[html,forExport])
    await frame.dispose()
  }
})

test('缺失或损坏启动描述及旧服务器均明确失败，绝不降级为同源加载',async()=>{
  for(const response of [new Response('',{status:404}),new Response('',{status:405}),Response.json({}),Response.json({contentHost:{}}),...[0,-1,65536,1.5,'12345'].map(port=>Response.json({contentHost:{port}}))]){
    const calls=[]
    const fetcher=async(url)=>{calls.push(url);return response}
    await assert.rejects(loadGeneratedFrame('<script>parent.document</script>',{fetcher}),/连不上 hiCanvas 的后台服务/)
    assert.deepEqual(calls,['/api/health'])
  }
})

// The host's side, as much of it as a page talks to: `has` are the frames it holds for the page.
function contentHost(){
  const on={port:12345,has:new Map(),calls:[],answers:[],count:0}
  on.fetcher=async(url,{method='GET',body}={})=>{
    if(url==='/api/health'){on.calls.push('health');return Response.json({contentHost:{port:on.port}})}
    const said=JSON.parse(body)
    on.calls.push(method==='POST'?'POST':[method,Object.keys(said.instances).length])
    const refused=on.answers.shift()
    if(refused instanceof Error)throw refused
    if(refused)return new Response('{}',{status:refused})
    if(method==='POST'){
      const id=String(++on.count).padStart(48,'0'),revokeToken='b'.repeat(48)
      on.has.set(id,revokeToken)
      return Response.json({id,revokeToken,url:`http://${id}.localhost:${on.port}/document.html`,leaseMs:1800000})
    }
    const gone=Object.keys(said.instances).filter(id=>!on.has.has(id))
    if(method==='DELETE')for(const id of Object.keys(said.instances))on.has.delete(id)
    return Response.json({gone})
  }
  return on
}
const settled=async()=>{for(let turn=0;turn<20;turn++)await new Promise(resolve=>setImmediate(resolve))}

test('一分钟报一次「还在」，几个网页合成一句；都放手了就不再报（#854）',async t=>{
  t.mock.timers.enable({apis:['setInterval']})
  const on=contentHost(),frames=[]
  for(let index=0;index<3;index++)frames.push(await loadGeneratedFrame('page',{fetcher:on.fetcher}))
  on.calls.length=0
  for(let minute=0;minute<2;minute++){t.mock.timers.tick(60000);await settled()}
  assert.deepEqual(on.calls,[['PUT',3],['PUT',3]])
  await Promise.all(frames.map(frame=>frame.dispose()))
  on.calls.length=0
  t.mock.timers.tick(600000);await settled()
  assert.deepEqual(on.calls,[])
})

test('服务说没有了：告诉主人一次，画面和通道先留着，放手时不再去撤；服务一时连不上不算没有（#854）',async t=>{
  t.mock.timers.enable({apis:['setInterval']})
  const on=contentHost(),lost=[]
  const [one,two]=await Promise.all(['one','two'].map(name=>loadGeneratedFrame(name,{fetcher:on.fetcher,onInvalidated:()=>lost.push(name)})))
  on.answers.push(new TypeError('Load failed'),503)
  for(let minute=0;minute<2;minute++){t.mock.timers.tick(60000);await settled()}
  assert.deepEqual([lost,one.disposed],[[],false])
  on.has.delete(new URL(one.attributes.src).hostname.split('.')[0])
  for(let minute=0;minute<2;minute++){t.mock.timers.tick(60000);await settled()}
  assert.deepEqual([lost,one.disposed],[['one'],false])
  on.calls.length=0
  await one.dispose()
  assert.deepEqual([on.calls,one.disposed],[[],true])
  await two.dispose()
  assert.deepEqual(on.calls,[['DELETE',1]])
})

test('后台服务重启、换了端口：重新问一次地址就能用，不拿旧的端口说它不对（#854）',async t=>{
  const on=contentHost(),before=await loadGeneratedFrame('before',{fetcher:on.fetcher})
  t.after(()=>before.dispose())
  on.port=23456
  const after=await loadGeneratedFrame('after',{fetcher:on.fetcher})
  t.after(()=>after.dispose())
  assert.equal(new URL(after.attributes.src).port,'23456')
  assert.deepEqual(on.calls,['health','POST','POST','health'])
})

test('第一次没问到服务在哪，下一个网页会再问，不会从此都打不开（#854）',async t=>{
  const on=contentHost()
  let asked=0
  const fetcher=(url,options)=>url==='/api/health'&&++asked===1?Promise.reject(new TypeError('Load failed')):on.fetcher(url,options)
  await assert.rejects(loadGeneratedFrame('first',{fetcher}),error=>error.again==='away')
  const frame=await loadGeneratedFrame('second',{fetcher})
  t.after(()=>frame.dispose())
  assert.ok(frame.attributes.src)
})

test('没给的原因说成大白话，中英文都不带「实例」和数字；过一会儿能好的标出来（#854）',async()=>{
  const kinds=[[429,'busy'],[409,'busy'],[507,'full'],[503,'away'],[413,undefined],[500,undefined],[403,undefined]],said=new Set()
  for(const [status,again] of kinds){
    const on=contentHost();on.answers.push(status)
    const error=await loadGeneratedFrame('page',{fetcher:on.fetcher}).then(()=>null,error=>error)
    assert.equal(error.again,again,String(status))
    for(const language of ['zh-cn','en'])said.add(describeRender(error,language))
  }
  assert.equal(said.size,8)
  for(const sentence of said)assert.doesNotMatch(sentence,/实例|宿主|instance|host|\d/i)
  assert.ok(said.has('画板上的网页太多，这个放不下了。少放几个，它会自己显示出来。'))
})
