import '../tools/test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdir,mkdtemp,writeFile,rm,readdir} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {prepareOfflineSlide} from './slides-export.mjs'
import {shownFontsIn} from './content-defaults.mjs'
import {contentSandbox,isolatedContentSandbox,CONTENT_CAPABILITIES} from '../content-channel/content-policy.js'
const badHostAddress={code:'content-host',detail:/^The content host address is not valid/}

async function fixture(t){
  const directory=await mkdtemp(fileURLToPath(new URL('../.scratch/slides-export-',import.meta.url))),assets=join(directory,'assets');await mkdir(assets)
  t.after(()=>rm(directory,{recursive:true,force:true}))
  return {directory,assets,workspace:{storageFor:async()=>({canvasDir:directory})}}
}
const context={parentOrigin:'http://127.0.0.1:43385',conversationId:'legacy'}
test('离线封装本画板CSS、脚本及递归资源，外部在线引用原样保留并列清单',async t=>{
  const {workspace,assets}=await fixture(t)
  await writeFile(join(assets,'pixel.svg'),'<svg xmlns="http://www.w3.org/2000/svg"/>')
  await writeFile(join(assets,'theme.css'),'@import "nested.css";body{background:url(pixel.svg)}')
  await writeFile(join(assets,'nested.css'),'body{color:red}')
  await writeFile(join(assets,'main.js'),'import "./nested.js";window.localLoaded=true')
  await writeFile(join(assets,'nested.js'),'window.nestedLoaded=true')
  const html='<link rel="stylesheet" href="http://127.0.0.1:43385/assets/theme.css"><script type="module" src="main.js"></script><script src="https://cdn.example.invalid/online.js"></script><svg><image xlink:href="pixel.svg"/></svg>'
  const result=await prepareOfflineSlide(workspace,{...context,page:{html,sourceUrl:'/assets/page.html'}})
  assert.deepEqual(result.externalResources,['https://cdn.example.invalid/online.js'])
  assert.ok(result.page.includes('https://cdn.example.invalid/online.js'))
  assert.ok(result.page.includes('data:text/css;base64,'))
  assert.match(result.page,/xlink:href="data:image\/svg\+xml;base64,/)
  const script=result.page.match(/src="data:text\/javascript;base64,([^"]+)"/)[1]
  assert.match(Buffer.from(script,'base64').toString(),/import "data:text\/javascript;base64,/)
  assert.doesNotMatch(result.page,/127\.0\.0\.1|cowart\.local/)
  assert.match(result.playerScript,/hiCanvas offline-slides-bundle sha256:/)
})
test('打包的图和画板上看见的一样多：脚本里写全了地址的、别的画板的都带上，拼出来的不猜（#859）',async t=>{
  const {workspace,assets,directory}=await fixture(t),other=join(directory,'other')
  await mkdir(join(other,'assets'),{recursive:true})
  await writeFile(join(assets,'listed.png'),'listed');await writeFile(join(other,'assets','theirs.png'),'theirs')
  const boards={storageFor:async id=>id==='other'?{canvasDir:other}:workspace.storageFor(id)}
  const html='<img src="/c/other/assets/theirs.png"><script>const listed=["/assets/listed.png"],put="/assets/"+"listed.png"</script>'
  const {page}=await prepareOfflineSlide(boards,{...context,page:{html}}),data=text=>`data:image/png;base64,${Buffer.from(text).toString('base64')}`
  assert.ok(page.endsWith(`<img src="${data('theirs')}"><script>const listed=["${data('listed')}"],put="/assets/"+"listed.png"</script>`))
})
test('脚本里提到别的网站、本机别的端口上的图片，不拦导出，地址一个字都不动（#873）',async t=>{
  const {workspace,assets}=await fixture(t);await writeFile(join(assets,'listed.png'),'listed')
  const others='b="http://localhost:5173/assets/listed.png",c="https://example.com/assets/listed.png"'
  const html=`<script>const a="${context.parentOrigin}/assets/listed.png",${others}</script>`
  const {page,externalResources}=await prepareOfflineSlide(workspace,{...context,page:{html}})
  assert.ok(page.endsWith(`<script>const a="data:image/png;base64,${Buffer.from('listed').toString('base64')}",${others}</script>`),page.slice(-300))
  assert.deepEqual(externalResources,[])
})
test('缺的图、别的画板的样式照画板上那样空着（#859）；循环依赖明确失败，预检不留下任何导出目录',async t=>{
  const {workspace,assets,directory}=await fixture(t)
  for(const html of ['<img src="/assets/missing.svg">','<link rel="stylesheet" href="/c/other/assets/style.css">']){
    const {page}=await prepareOfflineSlide(workspace,{...context,page:{html}})
    assert.ok(page.endsWith(html))
  }
  await writeFile(join(assets,'cycle.css'),'@import "cycle.css";')
  await assert.rejects(prepareOfflineSlide(workspace,{...context,page:{html:'<link href="/assets/cycle.css">'}}),/循环/)
  assert.deepEqual(await readdir(directory),['assets'])
})
test('应用与离线的脚本、表单、弹窗及网络规则相同，只有来源隔离方式不同',()=>{
  assert.deepEqual(contentSandbox().split(' '),CONTENT_CAPABILITIES)
  assert.deepEqual(isolatedContentSandbox(`http://${'a'.repeat(48)}.localhost:43386`,{port:43386,parentOrigin:context.parentOrigin}).split(' ').filter(value=>value!=='allow-same-origin'),CONTENT_CAPABILITIES)
  assert.ok(!contentSandbox().includes('allow-same-origin'))
})
test('来源权限构造拒绝画板地址、伪造随机域、错误端口与缺失父来源',()=>{
  const valid=`http://${'a'.repeat(48)}.localhost:43386/document.html`,options={port:43386,parentOrigin:context.parentOrigin}
  const wrongs=[context.parentOrigin,'http://localhost:43386','http://attacker.localhost:43386',valid.replace('.localhost:', '.localhost.attacker.invalid:')]
  wrongs.push(valid.replace('43386','43387'),valid.replace('http:', 'https:'),valid.replace('http://','http://user@'))
  for(const value of wrongs)assert.throws(()=>isolatedContentSandbox(value,options),badHostAddress,value)
  const invalids=[{},{port:43386},{port:'43386',parentOrigin:context.parentOrigin},{...options,parentOrigin:valid}]
  invalids.push({...options,parentOrigin:'https://external.invalid'})
  for(const invalid of invalids)assert.throws(()=>isolatedContentSandbox(valid,invalid),badHostAddress)
})
test('正文引语、textarea里的标签与JS字符串不当作模块；外部base保持原解析',async t=>{
  const {workspace}=await fixture(t)
  const prose='<p>A note from "Alice"</p><textarea><img src="missing.svg"></textarea><script>const text=\'from "Nobody"\'</script>'
  assert.ok((await prepareOfflineSlide(workspace,{...context,page:{html:prose}})).page.endsWith(prose))
  const html='<base href="https://cdn.example.invalid/deck/"><img src="logo.png">'
  const result=await prepareOfflineSlide(workspace,{...context,page:{html}})
  assert.ok(result.page.endsWith(html))
  assert.deepEqual(result.externalResources,['https://cdn.example.invalid/deck/','https://cdn.example.invalid/deck/logo.png'])
})
test('离线幻灯片里的字体名照作者写的，不带画板上显示时换上的（#848）',async t=>{
  const {workspace}=await fixture(t),fonts='font:600 40px -apple-system, BlinkMacSystemFont, sans-serif'
  const html=`<style>h1{${fonts}}</style><h1 style="font-family:system-ui">标题</h1>`
  assert.notEqual(shownFontsIn(html,'zh-cn'),html)
  const {page}=await prepareOfflineSlide(workspace,{...context,page:{html}})
  assert.ok(page.endsWith(html))
  assert.doesNotMatch(page,/hicanvas-(?:system|chinese|no-apple|ui|sans)/)
})
test('同一大资源重复内联及无环分叉在分配超限产物前失败',async t=>{
  const {workspace,assets,directory}=await fixture(t)
  await writeFile(join(assets,'large.png'),Buffer.alloc(9*1024*1024))
  await writeFile(join(assets,'branch.css'),'body{background:url(large.png)}')
  for(const html of ['<img src="large.png">'.repeat(3),'<link href="branch.css">'.repeat(3)]){
    await assert.rejects(prepareOfflineSlide(workspace,{...context,page:{html,sourceUrl:'/assets/page.html'}}),
      error=>error.status===413&&/展开/.test(error.message))
  }
  assert.deepEqual(await readdir(directory),['assets'])
})
test('一页里有4 MB的图照样封得成，写在网页里的、放在画板上的都行；一页到32 MiB为止，说清是这一页太大（#874）',async t=>{
  const {workspace,assets}=await fixture(t),picture=Buffer.alloc(4*1024*1024,7),address=`data:image/png;base64,${picture.toString('base64')}`
  await writeFile(join(assets,'photo.png'),picture)
  for(const html of [`<img src="${address}">`,'<img src="/assets/photo.png">']){
    const {page}=await prepareOfflineSlide(workspace,{...context,page:{html}})
    assert.ok(page.endsWith(`<img src="${address}">`),html.slice(0,40))
  }
  for(const html of ['',' ','x'.repeat(32*1024*1024+1)]){
    await assert.rejects(prepareOfflineSlide(workspace,{...context,page:{html}}),error=>error.status===413&&/^这一页/.test(error.message))
  }
})
test('外部base不改变绝对本地资源的身份，本地base目录本身不当成文件',async t=>{
  const {workspace,assets}=await fixture(t)
  await writeFile(join(assets,'pixel.svg'),'<svg xmlns="http://www.w3.org/2000/svg"/>')
  for(const html of ['<base href="https://cdn.example.invalid/"><img src="http://127.0.0.1:43385/assets/pixel.svg">','<base href="/assets/"><img src="pixel.svg">']){
    const result=await prepareOfflineSlide(workspace,{...context,page:{html}})
    assert.match(result.page,/src="data:image\/svg\+xml;base64,/)
    assert.doesNotMatch(result.page,/127\.0\.0\.1|cowart\.local/)
  }
})
