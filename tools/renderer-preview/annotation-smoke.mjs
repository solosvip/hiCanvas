// The annotation check's page work in WebKit (#622): run as a script on a manifest (annotation-check.mjs
// starts it with runWebKitProcess), it writes what it saw to the manifest's result.
import { readFile, writeFile } from 'node:fs/promises'
import { existsSync, lstatSync, realpathSync } from 'node:fs'
import { resolve, relative, isAbsolute, join, dirname, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import { launchWebKit, newWebKitPage } from '../webkit-page.mjs'
import { untilDrawn } from './wait-ready.mjs'

// Installed before loading the synthetic editor, in every document, child frames' too (WebKit runs
// a context's scripts in each). No original clipboard getter/native method is called.
function pageGuard() {
  if (globalThis.__HICANVAS_ANNOTATION_GUARD__) return
  const emit = globalThis.__annotationBoundary
  const block = name => { emit(JSON.stringify({denied:name})); throw new Error(`ANNOTATION_DENIED:${name}`) }
  const lock = (object,name,value) => Object.defineProperty(object,name,{value,writable:false,configurable:false})
  const memory = Object.freeze(Object.fromEntries(['read','readText','write','writeText'].map(name=>[name,()=>block('clipboard')])))
  Object.defineProperty(Navigator.prototype,'clipboard',{get:()=>memory,configurable:false});lock(navigator,'clipboard',memory)
  const exec = Document.prototype.execCommand
  lock(Document.prototype,'execCommand',function(name,...args){return /^(copy|cut|paste)$/i.test(name)?block('clipboard'):exec.call(this,name,...args)})
  for (const name of ['copy','cut','paste']) document.addEventListener(name,event=>{if(event.isTrusted){event.preventDefault();event.stopImmediatePropagation();block('clipboard')}},true)
  for (const name of ['print','alert','confirm','prompt','open','showOpenFilePicker','showSaveFilePicker','showDirectoryPicker']) if(typeof window[name]==='function')lock(window,name,()=>block(name==='print'?'print':'dialog'))
  if(typeof HTMLInputElement.prototype.showPicker==='function')lock(HTMLInputElement.prototype,'showPicker',()=>block('dialog'))
  document.addEventListener('click',event=>{if(event.target?.closest?.('input[type=file]')){event.preventDefault();event.stopImmediatePropagation();block('dialog')}},true)
  lock(window,'__HICANVAS_ANNOTATION_GUARD__',Object.freeze({intact:()=>navigator.clipboard===memory,probe(name){
    if(name==='clipboard')return navigator.clipboard.readText()
    if(name==='print')return window.print()
    if(name==='dialog')return window.alert('synthetic')
    if(name==='network')return fetch('https://annotation-denied.example.invalid/probe')
    if(name==='model')return fetch('/api/image-models/generate',{method:'POST'})
    if(name==='download'){const a=document.createElement('a');a.href='data:application/octet-stream;base64,c3ludGhldGlj';a.download='refused.bin';document.body.append(a);a.click();a.remove();return true}
    throw new Error('Unknown guard probe')
  }}))
  emit(JSON.stringify({ready:true,url:location.href}))
}

export async function annotationSmoke(manifest) {
  const root=fileURLToPath(new URL('../../',import.meta.url)),origin=new URL(manifest.url).origin
  const evidence={ok:false,mode:manifest.mode,pid:process.pid,fingerprint:manifest.fingerprint,violations:[],network:[],frames:[],samples:[],errors:[],runtime:process.versions}
  let target,deadline,browser,page
  const denied=name=>{
    evidence.violations.push(name)
    return new Error(`ANNOTATION_DENIED:${name}`)
  }
  const inside=(base,path)=>{
    const full=resolve(path),part=relative(base,full)
    if(!part||part==='..'||part.startsWith('..'+sep)||isAbsolute(part))throw denied('file-path')
    for(let current=full;current!==base;current=dirname(current))if(existsSync(current)&&(lstatSync(current).isSymbolicLink()||realpathSync(current)!==current))throw denied('file-path')
    return full
  }
  // Invalid output paths must reject the promise before any result is returned
  // to the shared entry, which writes successful and failed smoke evidence alike.
  if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)||new URL(origin).port==='43398')throw new Error('非合成本机地址。')
  inside(join(root,'.scratch'),manifest.output)
  inside(manifest.output,manifest.result)
  try {
    // A WebKit page in this Node process stands in for Electron's window. Nothing here reaches the
    // system's clipboard, dialogs or network for the page: no Electron main process holds them.
    browser=await launchWebKit()
    const opened=await newWebKitPage(browser,{width:1280,height:800})
    page=opened.playwright
    let closed=false
    target={
      webContents:opened.page,
      loadURL:url=>opened.page.loadURL(url),
      isDestroyed:()=>closed,
      destroy:()=>{
        closed=true
        opened.close().catch(()=>{})
      },
    }
    const wc=target.webContents,debug=wc.debugger,evaluate=code=>wc.executeJavaScript(code)
    wc.setWindowOpenHandler(()=>{
      denied('dialog')
      return {action:'deny'}
    })
    page.on('download',download=>{
      denied('download')
      download.cancel().catch(()=>{})
    })
    page.on('dialog',dialog=>{
      denied('dialog')
      dialog.dismiss().catch(()=>{})
    })
    wc.on('console-message',detail=>{
      if(detail.level==='error')evidence.errors.push(detail.message)
    })
    // What the page asks for: the preview and its content host only, and of the preview's /api/ only
    // its health and the content host's instances (a model's generation would be the rest).
    const allows=url=>{
      const board=['127.0.0.1','localhost'].includes(url.hostname)&&url.port===new URL(origin).port&&['http:','ws:'].includes(url.protocol)
      const content=manifest.contentPort&&url.protocol==='http:'&&Number(url.port)===manifest.contentPort&&/^[a-f0-9]{48}\.localhost$/.test(url.hostname)
      const external=!board&&!content&&!['data:','blob:','about:'].includes(url.protocol)
      const model=board&&url.pathname.startsWith('/api/')&&!['/api/health','/api/content-host/instances'].includes(url.pathname)
      return {external,model,allowed:!external&&!model}
    }
    await opened.context.route(()=>true,route=>{
      const request=route.request(),url=new URL(request.url()),{external,model,allowed}=allows(url)
      evidence.network.push({url:url.href,referrer:request.headers().referer,type:request.resourceType(),external,allowed,model})
      if(allowed)return route.continue()
      denied(model?'model':'network')
      return route.abort()
    })
    const check=(value,message)=>{if(!value)throw new Error(message)}
    const text=node=>(node?.text||'')+(node?.content||[]).map(text).join('')
    async function until(predicate,label){const end=Date.now()+12000;while(Date.now()<end){const value=await predicate();if(value)return value;await delay(20)}throw new Error(`标注等待超时：${label}`)}
    deadline=setTimeout(()=>{target?.destroy()},150000)
    // Each document's guard says it is in, or what it stopped, through this binding. A child frame's
    // saying it is in is what the green case waits for (Electron's had to pause each frame to put it in).
    await opened.context.exposeBinding('__annotationBoundary',({frame},payload)=>{
      const value=JSON.parse(payload)
      if(!value.ready)return void denied(value.denied)
      if(frame!==page.mainFrame())evidence.frames.push({url:value.url,installed:true})
    })
    await opened.context.addInitScript(`(${pageGuard.toString()})()`)
    const state=()=>evaluate('window.__HICANVAS_RENDERER_PREVIEW__?.getState()')
    const read=()=>evaluate('window.__HICANVAS_ANNOTATION_PROBE__.read()')
    const flush=()=>evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))')
    const key=async(keyCode,modifiers=[])=>{for(const type of ['keyDown','keyUp']){wc.sendInputEvent({type,keyCode,modifiers});await flush()}}
    const mouse=async(type,x,y)=>{wc.sendInputEvent({type,x:Math.round(x),y:Math.round(y),button:'left',clickCount:1,modifiers:type==='mouseMove'?['leftButtonDown']:[]});await flush()}
    const click=async(x,y)=>{await mouse('mouseDown',x,y);await mouse('mouseUp',x,y)}
    const button=async selector=>{
      const box=await evaluate(`(()=>{const n=document.querySelector(${JSON.stringify(selector)}),r=n?.getBoundingClientRect();if(!r||document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)!==n)throw Error('按钮未命中');return{x:r.x+r.width/2,y:r.y+r.height/2}})()`)
      await click(box.x,box.y)
    }
    async function load(kind,zoom=1){
      await target.loadURL(`${origin}/?gallery=annotation&case=${kind}&zoom=${zoom}&edgeScrolling=0`)
      await untilDrawn(evaluate)
      check(await evaluate('window.__HICANVAS_ANNOTATION_GUARD__.intact()'),'主文档守卫被覆盖')
    }
    // What is done with the tool: `smoke` writes labels, `output` makes the pictures of them; the rest are guard cases.
    if(!['smoke','output'].includes(manifest.mode)){
      await target.loadURL(`${origin}/__export_guard`)
      const [scope,probe]=manifest.mode.split('-')
      // A frame of another origin (localhost for 127.0.0.1) with its own guard, probed in itself.
      const child=`http://localhost:${new URL(origin).port}/__export_guard`
      let frame=null
      if(scope==='frame'||manifest.mode==='green'){
        await evaluate(`(()=>{const f=document.createElement('iframe');f.src=${JSON.stringify(child)};document.body.append(f)})()`)
        await until(()=>evidence.frames.some(row=>row.url===child),'子框安装确认')
        frame=page.frames().find(item=>item.url()===child)
      }
      const expression=`window.__HICANVAS_ANNOTATION_GUARD__.${manifest.mode==='green'?'intact()':`probe(${JSON.stringify(probe)})`}`
      let intact=false
      try{
        intact=await (frame?frame.evaluate(expression):evaluate(expression))
      }catch{}
      await delay(150)
      if(manifest.mode==='green')check(intact===true&&evidence.frames.some(row=>row.url===child),'子框守卫没有完整确认')
    }else if(manifest.mode==='smoke'){
      await load('drawing');await click(1100,300);await key('C')
      check((await state()).toolId==='annotation','原生C没有进入标注')
      await mouse('mouseDown',600,280);await mouse('mouseMove',607,280);await mouse('mouseUp',607,280)
      check(!(await state()).textEditing&&(await read()).commits===0,'短拖留下历史')
      await mouse('mouseDown',600,350);await mouse('mouseMove',700,400);await key('Escape');await mouse('mouseUp',700,400)
      check((await state()).toolId==='annotation'&&(await read()).commits===0,'Esc没有取消草稿')
      await mouse('mouseDown',500,280);await mouse('mouseMove',350,280);await mouse('mouseUp',350,280)
      const editing=await until(async()=>(await state()).textEditing,'标签编辑'),id=editing.id
      await wc.insertText('原生 标注 🙂');await flush()
      await debug.sendCommand('Input.imeSetComposition',{text:'组',selectionStart:1,selectionEnd:1});await key('Enter',['meta'])
      check((await state()).textEditing?.id===id,'组字中误完成标注')
      await debug.sendCommand('Input.insertText',{text:'组字'});await flush();await key('Escape')
      await until(async()=>!(await state()).textEditing,'保存标签')
      const first=await read(),record=first.document.store[id]
      check(record.meta.cowartAnnotationArrow===true&&record.props.labelPosition===0&&record.props.bend===18,'标注身份/弧度/起点标签不符')
      check(text(record.props.richText).replace(/\u00a0/g,' ')==='原生 标注 🙂组字','原生中文/emoji/组字最终内容不符')
      check(first.commits===1&&!Object.values(first.document.store).some(r=>r.typeName==='binding'),'新建标签不为一次提交或误绑定')
      evidence.samples.push({case:'native-first-label',first})
      await writeFile(join(manifest.output,'annotation-label.png'),await wc.capturePage().then(image=>image.toPNG()))
      await key('Z',['meta']);await until(async()=>!(await read()).document.store[id],'一步撤销')
      check((await read()).document.store['shape:annotation-unrelated'],'撤销删掉无关图形')
      await key('Z',['meta','shift']);await until(async()=>!!(await read()).document.store[id],'一步重做')
      // Document redo intentionally leaves session selection empty. Re-select
      // through native input before exercising the existing Enter-to-edit rule.
      await click(500,280);await until(async()=>(await state()).selectedIds.includes(id),'重做后选择标注')
      await key('Enter');await until(async()=>(await state()).textEditing?.id===id,'重新改字');await wc.insertText('失焦保存');await button('[data-annotation-cancel]')
      await until(async()=>!(await state()).textEditing,'失焦保存')
      // The click gives the button the focus where WebKit does so (Linux's), not on a Mac (as Safari):
      // there it goes to the page, and the canvas has the keys.
      const clickFocuses=process.platform!=='darwin',blurred=await read()
      const focused=clickFocuses?blurred.state.inputContext.owner==='button'&&blurred.active==='cancel'
        :blurred.state.inputContext.owner==='canvas'&&blurred.active==='BODY'
      check(blurred.commits===2&&focused,'失焦未干净保存/抢走按钮焦点')
      check(text(blurred.document.store[id].props.richText)==='失焦保存','再次改字失焦保存丢字')
      evidence.samples.push({case:'native-drawing-history-composition-blur',first,blurred})
      check(!evidence.violations.length,'专项产生了外部作用')
    }else{
      let reference
      for(const [zoom,dpr]of [[1,1],[.5,2],[2,1]]){
        await debug.sendCommand('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:dpr,mobile:false})
        await load('static',zoom);const before=await read();await button('[data-annotation-capture]')
        const after=await until(async()=>{const r=await read();return r.output.history.length&&r},'实际PNG')
        const result=after.output.history.at(-1),pixels=await evaluate('window.__HICANVAS_ANNOTATION_PROBE__.pixels([[225,245],[375,245],[225,335],[375,335]],[{x:402,y:280,w:155,h:150},{x:565,y:410,w:160,h:100}])')
        check(JSON.stringify(pixels.rgba)===JSON.stringify([[255,0,0,255],[0,255,0,255],[0,0,255,255],[255,255,0,255]]),'四角色标PNG像素不符')
        check(pixels.regions[0].red>20&&pixels.regions[1].dark>20,'PNG缺少底图以外的标注箭头/文字像素')
        check(pixels.width===result.width&&pixels.height===result.height&&result.ids.length===3,'PNG编码尺寸或标注集合不符')
        check(JSON.stringify(before.document)===JSON.stringify(after.document)&&before.commits===after.commits&&JSON.stringify(before.state.camera)===JSON.stringify(after.state.camera)&&JSON.stringify(before.state.selectedIds)===JSON.stringify(after.state.selectedIds),'截图改了原稿/选择/视角/历史')
        if(reference)check(JSON.stringify([result.width,result.height,result.bounds])===reference,'缩放/DPR改变截图尺寸');else reference=JSON.stringify([result.width,result.height,result.bounds])
        evidence.samples.push({case:'actual-png',zoom,dpr,result,pixels})
      }
      for(const [kind,width,height,allowed]of [['fraction',790,410,true],['edge',4096,164,true],['edge-over',4097,164,false],['area',4000,4000,true],['area-over',4000,4001,false],['web',528,408,true],['slides',528,408,true]]){
        // Capture only after mounted generated content bound its channel (#141 merge
        // run 2026-11-27: under load the web case clicked first and was refused).
        await load(kind);await until(()=>evaluate('window.__HICANVAS_ANNOTATION_PROBE__.mediaReady()'),`${kind}内容通道就绪`);await button('[data-annotation-capture]')
        const result=await until(async()=>{const r=await read();return !r.output.busy&&(r.output.history.length||r.output.lastError)&&r},kind)
        if(allowed){const row=result.output.history.at(-1),pixels=await evaluate('window.__HICANVAS_ANNOTATION_PROBE__.pixels()');check(row.width===width&&row.height===height&&pixels.width===width&&pixels.height===height,`${kind}实际PNG尺寸不符`);evidence.samples.push({case:kind,result:row,pixels})}
        else{check(result.output.renders===0&&result.output.history.length===0&&result.output.message.includes(`${width}×${height}`),`${kind}未前置拒绝/尺寸提示不符`);evidence.samples.push({case:kind,output:result.output})}
      }
      check(!evidence.violations.length,'专项产生了外部作用')
    }
    if(['green','smoke','output'].includes(manifest.mode))check(!evidence.errors.length,`浏览器异常：${JSON.stringify(evidence.errors)}`)
    evidence.ok=!evidence.violations.length
  }catch(error){
    evidence.error=String(error.stack||error)
    try{if(target&&!target.isDestroyed())evidence.diagnostic=await target.webContents.executeJavaScript('window.__HICANVAS_ANNOTATION_PROBE__?.read()')}catch{}
  }
  finally{
    clearTimeout(deadline)
    await browser?.close()
  }
  return evidence
}

// Run as a script: the manifest is the last argument. One whose output or result is not where it may
// be is refused before anything is written, and says why on stderr (annotation-check.mjs reads it).
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const manifest=JSON.parse(await readFile(process.argv.at(-1),'utf8'))
  let evidence
  try{
    evidence=await annotationSmoke(manifest)
  }catch(error){
    console.error(error)
    process.exit(1)
  }
  await writeFile(manifest.result,JSON.stringify(evidence,null,2))
  process.exit(evidence.ok?0:1)
}
