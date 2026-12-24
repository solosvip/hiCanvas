import '../tools/test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { createContentHost } from './content-host.mjs'
import { awakeTime } from './awake-time.mjs'
import { PLACES_SCRIPT } from '../content-channel/index.js'

const request = (url, host) => new Promise((resolve, reject) => {
  const parsed = new URL(url)
  const req = http.get({hostname:'127.0.0.1',port:parsed.port,path:parsed.pathname,headers:{host:host||parsed.host}}, res => {
    const parts=[];res.on('data',x=>parts.push(x));res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,text:Buffer.concat(parts).toString()}))
  });req.on('error',reject)
})
test('内容宿主按实例登记不同来源，仅发布文档并可立即撤销', async t => {
  const host=createContentHost()
  t.after(()=>host.close())
  const one=await host.register({html:'<h1>one</h1>',parentOrigin:'http://127.0.0.1:43218'})
  const two=await host.register({html:'<h1>two</h1>',parentOrigin:'http://127.0.0.1:43218'})
  assert.notEqual(new URL(one.url).hostname,new URL(two.url).hostname)
  assert.match(new URL(one.url).hostname,/^[a-f0-9]{48}\.localhost$/)
  assert.ok(new URL(one.url).port)
  assert.ok((await request(one.url)).text.endsWith('<h1 data-hicanvas-at=0 >one</h1>'))
  assert.equal((await request(one.url,'not-registered.localhost:'+new URL(one.url).port)).status,403)
  assert.equal((await request(new URL('/api/canvas',one.url))).status,404)
  host.revoke(one.id,one.revokeToken)
  assert.equal((await request(one.url)).status,403)
  assert.equal((await request(two.url)).status,200)
})
test('实例脚本只发布固定白名单，别的实例路径、穿越和白名单外均不可读',async t=>{
  const host=createContentHost();t.after(()=>host.close())
  const one=await host.register({html:'<!doctype html><h1>channel</h1>',parentOrigin:'http://127.0.0.1:43218'})
  const two=await host.register({html:'two',parentOrigin:'http://127.0.0.1:43218'})
  const page=await request(one.url)
  assert.ok(page.text.startsWith(`<!doctype html>${PLACES_SCRIPT}<script type="module"`))
  const script=page.text.match(/src="([^"]+)"/)[1]
  const bootstrap=await request(new URL(script,one.url))
  assert.equal(bootstrap.status,200)
  assert.match(bootstrap.headers['content-type'],/^text\/javascript/)
  assert.match(bootstrap.text,/installContentChild/)
  assert.equal((await request(new URL(script,two.url))).status,404)
  for(const path of ['index.js','parent.js','../../server/content-host.mjs','%2e%2e%2f%2e%2e%2fserver/content-host.mjs']){
    assert.equal((await request(new URL('/.hicanvas-channel/'+one.id+'/'+path,one.url))).status,404,path)
  }
})
test('实例到期不可读取或复活，资源和总量受限，管理能力不能伪造', async t => {
  let clock=100
  const host=createContentHost({now:()=>clock,ttl:50,maxHtmlBytes:30,maxTotalBytes:60,maxInstances:2})
  t.after(()=>host.close())
  await assert.rejects(host.register({html:'x'.repeat(31),parentOrigin:'http://127.0.0.1:43218'}),e=>e.status===413)
  const one=await host.register({html:'<p>one</p>',parentOrigin:'http://127.0.0.1:43218'})
  assert.throws(()=>host.revoke(one.id,'wrong'),e=>e.status===403)
  assert.equal((await request(one.url)).status,200)
  clock=151
  assert.equal((await request(one.url)).status,403)
  assert.throws(()=>host.renew(one.id,one.revokeToken),e=>e.status===403)
})
test('登记受实例数和宿主总字节限制，撤销后容量可复用',async t=>{
  const parentOrigin='http://127.0.0.1:43218'
  const count=createContentHost({maxInstances:1}),bytes=createContentHost({maxTotalBytes:16})
  t.after(()=>count.close());t.after(()=>bytes.close())
  const one=await count.register({html:'one',parentOrigin})
  await assert.rejects(count.register({html:'two',parentOrigin}),e=>e.status===507)
  count.revoke(one.id,one.revokeToken)
  assert.ok((await count.register({html:'two',parentOrigin})).url)
  await bytes.register({html:'12345',parentOrigin})
  await assert.rejects(bytes.register({html:'6789',parentOrigin}),e=>e.status===507)
})

test('编辑原文是每实例固定纯文本，保留资源原址且计入总内存',async t=>{
  const parentOrigin='http://127.0.0.1:43218',html='<img src="http://cowart.local/assets/sample.png">'
  const host=createContentHost({prepare:async text=>({path:'/document.html',files:new Map([['/document.html',{bytes:Buffer.from(text.replace('http://cowart.local','')),type:'text/html'}]])})})
  t.after(()=>host.close())
  const one=await host.register({html,parentOrigin}),two=await host.register({html:'two',parentOrigin})
  const path='/.hicanvas-channel/'+one.id+'/edit-source.txt'
  const original=await request(new URL(path,one.url))
  assert.equal(original.text,html)
  assert.match(original.headers['content-type'],/^text\/plain/)
  assert.equal(original.headers['x-content-type-options'],'nosniff')
  assert.equal((await request(new URL(path,two.url))).status,404)
  const limited=createContentHost({maxTotalBytes:9});t.after(()=>limited.close())
  await assert.rejects(limited.register({html:'12345',parentOrigin}),e=>e.status===507)
  host.revoke(one.id,one.revokeToken)
  assert.equal((await request(new URL(path,one.url))).status,403)
})

// #876: what a page's words are edited by (content-channel/page-words.js).
test('显示的网页在每个标签上标出它写在原文哪里，排在最前的一小段脚本负责收走；导出影片用的那份不标',async t=>{
  const html='<!doctype html>\n<h1 class=a>字</h1><script>const s="<p>不是标签</p>"</script>',parentOrigin='http://127.0.0.1:43218'
  const host=createContentHost();t.after(()=>host.close())
  const shown=(await request((await host.register({html,parentOrigin})).url)).text
  assert.ok(shown.startsWith('<!doctype html>'+PLACES_SCRIPT),'收记号的脚本要排在最前')
  assert.ok(shown.endsWith('\n<h1 data-hicanvas-at=16  class=a>字</h1><script data-hicanvas-at=34 >const s="<p>不是标签</p>"</script>'),shown)
  const frames=(await request((await host.register({html,parentOrigin,forExport:true})).url)).text
  assert.ok(!/data-hicanvas-at|hicanvas-places/.test(frames)&&frames.endsWith(html.slice(15)))
})

test('成功续租可跨过原到期点，新的到期时间仍会回收',async t=>{
  let clock=100
  const host=createContentHost({now:()=>clock,ttl:50});t.after(()=>host.close())
  const one=await host.register({html:'lease',parentOrigin:'http://127.0.0.1:43218'})
  clock=125;host.renew(one.id,one.revokeToken)
  clock=151;assert.equal((await request(one.url)).status,200)
  clock=176;assert.equal((await request(one.url)).status,403)
})

test('并发登记不能在异步通道准备期间超出实例配额',async t=>{
  const host=createContentHost({maxInstances:1});t.after(()=>host.close())
  const attempts=await Promise.allSettled(['one','two'].map(html=>host.register({html,parentOrigin:'http://127.0.0.1:43396'})))
  assert.equal(attempts.filter(result=>result.status==='fulfilled').length,1)
  assert.equal(attempts.find(result=>result.status==='rejected')?.reason.status,507)
})

const parentOrigin = 'http://127.0.0.1:43218'
const page = text => ({ html: `<h1>${text}</h1>`, parentOrigin })
const shows = async instance => (await request(instance.url)).status === 200

test('一块板上 24 个网页一起来，一个都不拒绝，按先后准备好（#854）', async t => {
  let together = 0, most = 0
  const prepare = async html => {
    most = Math.max(most, ++together)
    await new Promise(resolve => setImmediate(resolve))
    together--
    return { path: '/document.html', files: new Map([['/document.html', { bytes: Buffer.from(html), type: 'text/html' }]]) }
  }
  const host = createContentHost({ prepare, maxWaiting: 24 }); t.after(() => host.close())
  const made = await Promise.all(Array.from({ length: 24 }, (_, index) => host.register(page(index))))
  assert.equal(new Set(made.map(instance => instance.url)).size, 24)
  assert.deepEqual(await Promise.all(made.map(shows)), made.map(() => true))
  assert.equal(most, 4, '同时准备的照旧不超过 4 个')
})

test('等太久、或排的人太多才说忙（429）；前面的做完，后面的接着做', async t => {
  const held = []
  const prepare = html => new Promise(resolve => held.push(() => resolve({
    path: '/document.html', files: new Map([['/document.html', { bytes: Buffer.from(html), type: 'text/html' }]]),
  })))
  const host = createContentHost({ prepare, wait: 40, maxWaiting: 1 }); t.after(() => host.close())
  const four = Array.from({ length: 4 }, (_, index) => host.register(page(index)))
  const fifth = host.register(page('fifth'))
  await assert.rejects(host.register(page('sixth')), error => error.status === 429, '排队的位置满了，马上说')
  await assert.rejects(fifth, error => error.status === 429, '等过了时限')
  const next = host.register(page('next'))
  while (held.length < 4) await new Promise(resolve => setImmediate(resolve))
  for (const go of held.splice(0)) go()
  await Promise.all(four)
  while (!held.length) await new Promise(resolve => setImmediate(resolve))
  held[0]()
  assert.ok(await shows(await next))
})

test('满了先收走两分半没出过声的，最久的先收；一直在报的不动；都在报就说满了，一个也不收（#854）', async t => {
  let clock = 0
  const host = createContentHost({ now: () => clock, maxInstances: 3 }); t.after(() => host.close())
  const oldest = await host.register(page('oldest'))
  clock = 60000
  const older = await host.register(page('older')), alive = await host.register(page('alive'))
  clock = 180000
  host.renew(alive.id, alive.revokeToken)
  await assert.doesNotReject(host.register(page('fourth')))
  assert.deepEqual([await shows(oldest), await shows(older), await shows(alive)], [false, true, true])
  await assert.rejects(host.register(page('fifth')), error => error.status === 507, '剩下的都没到两分半')
  assert.deepEqual([await shows(older), await shows(alive)], [true, true])
  clock = 210000
  await assert.doesNotReject(host.register(page('sixth')))
  assert.deepEqual([await shows(older), await shows(alive)], [false, true])
})

test('没满时，没出声的也不收；真正的上限是 128 MB', async t => {
  let clock = 0
  const picture = Buffer.alloc(30 * 1024 * 1024)
  const prepare = async html => ({ path: '/document.html', files: new Map([
    ['/document.html', { bytes: Buffer.from(html), type: 'text/html' }], ['/assets/picture.png', { bytes: picture, type: 'image/png' }],
  ]) })
  const host = createContentHost({ now: () => clock, prepare }); t.after(() => host.close())
  const made = []
  for (let index = 0; index < 4; index++) made.push(await host.register(page(index)))
  await assert.rejects(host.register(page('fifth')), error => error.status === 507, '四个各 30 MB，第五个就过了 128 MB')
  clock = 20 * 60000
  assert.deepEqual(await Promise.all(made.map(shows)), [true, true, true, true])
  await assert.doesNotReject(host.register(page('fifth')))
  assert.deepEqual(await Promise.all(made.map(shows)), [false, true, true, true], '腾够地方就停手')
  const small = createContentHost(); t.after(() => small.close())
  for (let index = 0; index < 200; index++) await small.register(page(index))
})

test('电脑睡一夜不算时间，醒来照常能用；醒着三十分钟没出声才收（#854）', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 23) })
  const pass = ms => t.mock.timers.setTime(Date.now() + ms)
  const host = createContentHost(); t.after(() => host.close())
  const one = await host.register(page('night'))
  pass(8 * 3600000)
  assert.ok(await shows(one))
  assert.doesNotThrow(() => host.renew(one.id, one.revokeToken))
  for (let minute = 0; minute < 29; minute++) { pass(60000); assert.ok(await shows(one), `醒着第 ${minute + 1} 分钟`) }
  pass(60000)
  assert.equal(await shows(one), false)
})

test('醒着的时间：一分钟一分钟地加，睡过去的、往回拨的都不加', () => {
  let clock = 1000
  const awake = awakeTime({ now: () => clock })
  const after = ms => { clock += ms; return awake() }
  assert.deepEqual([after(60000), after(8 * 3600000), after(60000), after(-3600000), after(60000)], [60000, 60000, 120000, 120000, 180000])
})
