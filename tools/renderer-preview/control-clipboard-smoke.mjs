// The control-clipboard check's page in WebKit (#622), run by control-clipboard-check.mjs in a Node process of its
// own. Buttons, toolbar buttons, links and closed menu triggers own copy, cut and paste for the canvas; forms, text
// editing, open menus, video and composing keep theirs. The page reaches no clipboard: copy, cut and paste are
// untrusted ClipboardEvents with a private DataTransfer, the page's clipboard and execCommand's refuse (embeds-smoke.mjs),
// and the driver never sends ⌘C, ⌘X or ⌘V (webkit-page.mjs). There is no main process whose clipboard, dialogs and
// shell would need locking, as Electron's had: a dialog, download, window or page of its own is stopped and counted.
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { launchWebKit, newWebKitPage } from '../webkit-page.mjs'
import { stages } from './native-part.mjs'
import { prepareEmbedsProbeWebKit } from './embeds-smoke.mjs'
import { untilDrawn } from './wait-ready.mjs'

let browser, target, manifest, finishing = false
const errors = [], violations = [], samples = [], commits = [], proof = {}
// Each control and each protected owner of the keys from a board of its own, shared by several machines (#883).
const stage = stages('control-clipboard')
let went = null
const boundary = 'WebKit pointer/focus/history/text; untrusted private ClipboardEvent only. Page clipboard denied.'
async function finish(error) {
  if (finishing) return
  finishing = true
  if (error) errors.push(String(error.stack || error))
  try {
    if (error && target && !target.webContents.isDestroyed()) {
      await writeFile(join(manifest.output, 'failure.png'), (await target.webContents.capturePage()).toPNG())
      await writeFile(join(manifest.output, 'failure-state.json'), JSON.stringify((await state()) ?? null, null, 2))
    }
  } catch (failure) { errors.push(`Failure capture: ${failure.stack || failure}`) }
  try {
    if (manifest) await writeFile(manifest.result, JSON.stringify({ ok: !errors.length && !violations.length, pid: process.pid,
      fingerprint: manifest.fingerprint, boundary, stages: went, samples, proof, errors, violations, commits, runtime: process.versions }, null, 2))
    else process.stderr.write(`${errors.join('\n')}\n`)
  } catch (failure) { process.stderr.write(`${failure.stack || failure}\n`) }
  await browser?.close().catch(() => {})
  process.exit(error || errors.length || violations.length ? 1 : 0)
}
process.on('uncaughtException', finish); process.on('unhandledRejection', finish)
manifest = JSON.parse(await readFile(process.argv.at(-1), 'utf8'))
const origin = new URL(manifest.url).origin
if (!origin.startsWith('http://127.0.0.1:')) throw new Error('仅允许本机隔离宿主。')
const check = (ok, message) => { if (!ok) throw Error(message) }
const evaluate = code => target.webContents.executeJavaScript(code)
const state = () => evaluate('window.__HICANVAS_RENDERER_PREVIEW__?.getState()')
const flush = () => evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
const mod = process.platform === 'darwin' ? 'meta' : 'control'
async function until(predicate, label) {
  const end = Date.now() + 10000
  while (Date.now() < end) { const s = await state(); if (s?.error) throw Error(s.error); if (await predicate(s)) return s; await delay(20) }
  throw Error(`${label}超时：${JSON.stringify(await state())}`)
}
async function key(keyCode, modifiers = []) {
  for (const type of ['keyDown', 'keyUp']) target.webContents.sendInputEvent({ type, keyCode, modifiers })
  await flush()
}
async function point(x, y, clickCount = 1) {
  for (const type of ['mouseMove', 'mouseDown', 'mouseUp']) target.webContents.sendInputEvent({ type, x, y, button: 'left', clickCount })
  await flush()
}
async function click(selector) {
  const p = await evaluate(`(()=>{const n=document.querySelector(${JSON.stringify(selector)}),r=n?.getBoundingClientRect();if(!r?.width||!r.height)throw Error('缺少可见控件');return{x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`)
  await point(p.x, p.y)
}
// WebKit on a Mac gives a button or a link no focus when clicked, as Safari: the page's body has it, and the canvas owns
// the input. A control has it there when the keyboard reaches it (Option-Tab) or the app gives it (a menu gives it back
// to its trigger on closing): so it is given here, after the click. WebKit elsewhere (the cloud's Linux) gives it on the
// click, as Chromium does.
const clickFocuses = process.platform !== 'darwin'
async function focus(owner) {
  const selector = `[data-control-225="${owner}"]`
  await click(selector)
  const clicked = clickFocuses ? `document.querySelector(${JSON.stringify(selector)})` : 'document.body'
  const after = await state()
  check(await evaluate(`document.activeElement===${clicked}`) && after.inputContext.owner === (clickFocuses ? owner : 'canvas'), `${owner}点了之后焦点不对`)
  await evaluate(`document.querySelector(${JSON.stringify(selector)}).focus();void 0`); await flush()
  check((await state()).inputContext.owner === owner, `${owner}真实焦点未到位`)
  check(await evaluate(`document.activeElement?.getAttribute('data-control-225')===${JSON.stringify(owner)}`), `${owner}焦点前提失败`)
}
async function event(type, formats = {}) {
  return evaluate(`(()=>{const data=new DataTransfer();for(const [type,value]of Object.entries(${JSON.stringify(formats)}))data.setData(type,value);const e=new ClipboardEvent(${JSON.stringify(type)},{clipboardData:data,bubbles:true,cancelable:true,composed:true});document.activeElement.dispatchEvent(e);return{trusted:e.isTrusted,prevented:e.defaultPrevented}})()`)
}
async function load(gallery) {
  if (await evaluate('Boolean(window.__HICANVAS_RENDERER_PREVIEW__)')) await pageBoundary()
  await target.loadURL(`${manifest.url}/?gallery=${gallery}&board=source&edgeScrolling=0&reduceMotion=1`)
  await untilDrawn(evaluate); target.webContents.focus()
  await evaluate(`(()=>{
    const controls=document.createElement('section');controls.id='controls225';controls.style='position:fixed;left:10px;top:100px;z-index:1000;display:grid;gap:8px';
    controls.innerHTML='<button data-control-225="button">ordinary</button><div role="toolbar"><button data-control-225="toolbar-button">toolbar</button></div><a href="#private" data-control-225="anchor">link</a><button aria-haspopup="menu" aria-expanded="false" data-control-225="menu-trigger">menu</button>';
    controls.querySelector('a').onclick=e=>e.preventDefault();document.body.append(controls);document.querySelector('#canvas').focus();
  })();void 0`)
  check(await evaluate('window.__hicanvasEmbedClipboardBoundary?.check()'), '页面剪贴板守卫缺失')
}
const signature = () => evaluate('window.__HICANVAS_EXTERNAL_CLIPBOARD_PROBE__.inspect().then(s=>s.signature)')
const notes = s => JSON.stringify(s.noteRecords)
async function pageBoundary() {
  check(await evaluate('window.__hicanvasEmbedClipboardBoundary?.check() && window.__embedClipboardViolations.length===0'), '页面剪贴板守卫身份或调用记录异常')
}
async function remember(label) {
  const s = await state()
  await pageBoundary()
  check(!s.lastError && !errors.length && !violations.length, `${label}错误：${JSON.stringify({ errors, violations, lastError: s.lastError })}`)
  samples.push({ label, state: s })
  await writeFile(join(manifest.output, 'samples.json'), JSON.stringify(samples, null, 2))
}
async function clipboardCases(owner) {
  await load('clipboard'); await key('A', [mod]); check((await state()).selectedIds.length === 2, '选择源对象失败')
  await focus(owner)
  const initial = await state(), original = await signature(), ids = initial.selectedIds, initialCommits = commits.length
  let sent = await event('copy')
  check(!sent.trusted && sent.prevented, `${owner}复制未经过私有事件`)
  const copied = await until(s => !s.clipboardBusy && s.privateClipboard.writes === 1, '复制')
  check(copied.revision === initial.revision && commits.length === initialCommits && await signature() === original, '复制改了文档')
  check(JSON.stringify(copied.selectedIds) === JSON.stringify(ids), '复制改了选区')
  const formats = copied.privateClipboard.formats
  sent = await event('paste', formats); check(!sent.trusted && sent.prevented, '粘贴未接管')
  const pasted = await until(s => !s.clipboardBusy && !s.submitting && s.renderedShapes === 4, '粘贴')
  check(commits.length === initialCommits + 1 && pasted.selectedIds.length === 2 && pasted.selectedIds.every(id => !ids.includes(id)), '粘贴未整次新增/选择新ID')
  check(JSON.stringify(pasted.selectedShapes.map(s => s.props)) === JSON.stringify(initial.selectedShapes.map(s => s.props)), '粘贴属性改变')
  const pastedSignature = await signature()
  await key('Z', [mod]); await until(s => !s.submitting && s.renderedShapes === 2, '撤销粘贴')
  check(await signature() === original, '粘贴一步撤销不精确')
  await key('Z', [mod, 'shift']); await until(s => !s.submitting && s.renderedShapes === 4, '重做粘贴')
  check(await signature() === pastedSignature, '粘贴一步重做不精确')
  await key('Z', [mod]); await until(s => !s.submitting && s.renderedShapes === 2, '恢复初态')
  await key('A', [mod]); await focus(owner)
  const beforeCutCommits = commits.length; sent = await event('cut')
  check(!sent.trusted && sent.prevented, '剪切未接管')
  const cut = await until(s => !s.clipboardBusy && !s.submitting && s.renderedShapes === 0, '剪切')
  check(commits.length === beforeCutCommits + 1 && cut.privateClipboard.writes === 2, '剪切不止一次IO/提交')
  await key('Z', [mod]); await until(s => !s.submitting && s.renderedShapes === 2, '撤销剪切')
  check(await signature() === original, '剪切一步撤销不精确')
  await key('Z', [mod, 'shift']); await until(s => !s.submitting && s.renderedShapes === 0, '重做剪切')
  await key('Z', [mod]); await until(s => !s.submitting && s.renderedShapes === 2, '恢复源板')
  await remember(`${owner}-clipboard`)
}
async function noteCase(owner) {
  await load('note-editing'); await point(400, 400); await focus(owner)
  const initial = await state()
  const rightPoint = s => {
    const handle = s.overlays.find(o => o.kind === 'note')?.handles.find(h => h.id === 'right')
    check(handle, '控件聚焦时没有续建入口')
    return { x: Math.round((handle.x + s.camera.x) * s.camera.z), y: Math.round((handle.y + s.camera.y) * s.camera.z) }
  }
  const clickRight = async () => { const p = rightPoint(await state()); await point(p.x, p.y) }
  rightPoint(initial)
  await writeFile(join(manifest.output, `${owner}-before-continuation.png`), (await target.webContents.capturePage()).toPNG())
  const source = notes(initial)
  await clickRight()
  let s = await until(s => s.textEditing?.kind === 'note' && s.textEditing.id !== 'shape:note', '指针续建')
  const id = s.textEditing.id
  await target.webContents.insertText(`CONTROL225 ${owner}`); await key('Escape')
  s = await until(s => !s.textEditing && !s.submitting && s.commitCalls === 1, '完成便签')
  const saved = notes(s)
  check(s.noteRecords.filter(r => r.type === 'note').length === 5 && JSON.stringify(s.noteRecords.find(r => r.id === id).props.richText).includes(`CONTROL225 ${owner}`), '续建没有保存整张便签及文字')
  await key('Z', [mod]); await until(s => !s.submitting && notes(s) === source, '续建一步撤销')
  await key('Z', [mod, 'shift']); await until(s => !s.submitting && notes(s) === saved, '续建一步重做')
  await point(400, 400); await focus(owner); await clickRight()
  s = await until(s => s.textEditing?.id === id, '复用相邻便签')
  check(s.noteRecords.filter(r => r.type === 'note').length === 5 && s.commitCalls === 1, '复用多建便签/提交')
  await key('Escape'); await remember(`${owner}-note`)
  await writeFile(join(manifest.output, `${owner}-note.png`), (await target.webContents.capturePage()).toPNG())
}
async function protectedCase(kind) {
  await load('clipboard'); await key('A', [mod])
  const markup = { input: '<input>', textarea: '<textarea></textarea>', contenteditable: '<div contenteditable="true">text</div>',
    menu: '<button aria-haspopup="menu" aria-expanded="true">expanded</button>', select: '<select><option>safe</option></select>',
    video: '<video tabindex="0" data-canvas-input-owner="video"></video>', 'text-editing': '<div tabindex="0" data-canvas-input-owner="text-editing">editing owner</div>',
    composition: '<button>composing</button>' }[kind]
  await evaluate(`(()=>{const n=document.createElement('section');n.id='protected225';n.innerHTML=${JSON.stringify(markup)};document.body.append(n);n.firstElementChild.focus();${kind === 'composition' ? "n.firstElementChild.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));" : ''}})();void 0`)
  const before = await state(), original = await signature(), beforeCommits = commits.length
  const owner = { menu: 'menu-trigger', select: 'select', 'text-editing': 'text-editing', composition: 'button' }[kind] || 'form'
  check(before.inputContext.owner === owner && (kind !== 'composition' || before.inputContext.isComposing), `${kind}保护前提失败`)
  for (const type of ['copy', 'cut', 'paste']) { const sent = await event(type, { 'text/plain': 'CONTROL225 PROTECTED' }); check(!sent.trusted && !sent.prevented, `${kind}截获${type}`) }
  await flush()
  const after = await state()
  check(await signature() === original && after.revision === before.revision && commits.length === beforeCommits && JSON.stringify(after.privateClipboard) === JSON.stringify(before.privateClipboard), `${kind}触发文档或剪贴板IO`)
  await remember(`${kind}-protected`)
  // The same real DOM contexts must hide the selected note's continuation.
  await load('note-editing'); await point(400, 400)
  await evaluate(`(()=>{const n=document.createElement('section');n.innerHTML=${JSON.stringify(markup)};document.body.append(n);n.firstElementChild.focus();${kind === 'composition' ? "n.firstElementChild.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));" : ''}})();void 0`)
  await flush()
  check(!(await state()).overlays.some(o => o.kind === 'note'), `${kind}显示了续建入口`)
  await pageBoundary()
}
async function run() {
  browser = await launchWebKit()
  // 1280 by 800, its own storage, no permissions (WebKit gives none unless asked); the page Playwright opens has the
  // focus, so pointer clicks move it as the host's focus routing expects.
  const opened = await newWebKitPage(browser, { width: 1280, height: 800 }), page = opened.playwright
  target = { webContents: opened.page, context: opened.context, loadURL: url => opened.page.loadURL(url) }
  const wc = target.webContents
  wc.setWindowOpenHandler(() => { violations.push('new-window'); return { action: 'deny' } })
  wc.on('will-navigate', e => { e.preventDefault(); violations.push('will-navigate') })
  page.on('download', download => { violations.push('download'); download.cancel().catch(() => {}) })
  page.on('dialog', dialog => { violations.push(`dialog:${dialog.type()}`); dialog.dismiss().catch(() => {}) })
  // What the page says in error, and what it throws (the driver passes both on as errors).
  wc.on('console-message', details => { if (details.level === 'error') errors.push(details.message) })
  wc.on('render-process-gone', (_e, details) => { errors.push(`render-process-gone:${details.reason}`) })
  // Requests: the preview's own, its socket and data only. Saves are counted: each case's one commit.
  await opened.context.route(() => true, route => {
    const request = route.request(), u = new URL(request.url())
    const allowed = u.origin === origin || u.protocol === 'ws:' && u.host === new URL(origin).host || ['data:', 'blob:', 'about:'].includes(u.protocol)
    const saves = ['/api/canvas/clipboard/paste', '/api/canvas/operations']
    if (request.method() === 'POST' && saves.includes(u.pathname)) commits.push({ path: u.pathname, method: request.method() })
    if (!allowed) { violations.push(`network:${request.url()}`); return route.abort() }
    return route.continue()
  })
  await opened.context.exposeBinding('__controlFault', (_source, payload) => { errors.push(payload) })
  await opened.context.addInitScript(`(()=>{
    // WebKit's stack holds only where it was thrown, not what: the error itself goes first.
    const told=value=>value instanceof Error?value+'\\n'+value.stack:String(value);
    addEventListener('error',e=>{__controlFault(e.error?told(e.error):e.message);e.preventDefault()});
    addEventListener('unhandledrejection',e=>{__controlFault(told(e.reason));e.preventDefault()});
    const deny=name=>()=>{__controlFault('Page boundary:'+name);throw Error('Page boundary:'+name)};
    for(const name of ['alert','confirm','prompt','print','open','showOpenFilePicker','showSaveFilePicker','showDirectoryPicker'])Object.defineProperty(window,name,{value:deny(name),configurable:false});
    for(const type of ['copy','cut','paste'])document.addEventListener(type,e=>{if(e.isTrusted){e.preventDefault();e.stopImmediatePropagation();__controlFault('Trusted OS clipboard event:'+type)}},true);
    document.addEventListener('click',e=>{if(e.target.closest?.('input[type=file],input[type=color]')){e.preventDefault();__controlFault('Native picker')}} ,true);
  })()`)
  proof.clipboard = await prepareEmbedsProbeWebKit(target)
  await target.loadURL('data:text/html,<title>control clipboard guard proof</title>')
  for (const marker of ['CONTROL_UNCAUGHT', 'CONTROL_REJECTION']) {
    const before = errors.length
    // From a script of the page's: WebKit tells the page only "Script error." of a throw in code it did not load.
    const probe = marker === 'CONTROL_UNCAUGHT' ? "queueMicrotask(()=>{throw Error('CONTROL_UNCAUGHT')})" : "Promise.reject(Error('CONTROL_REJECTION'))"
    await evaluate(`(()=>{const s=document.createElement('script');s.textContent=${JSON.stringify(probe)};document.head.append(s)})();void 0`)
    // The page tells its fault through a binding, and WebKit may tell the same throw again a moment later.
    const end = Date.now() + 2000
    while (!errors.slice(before).some(e => e.includes(marker)) && Date.now() < end) await delay(20)
    check(errors.slice(before).some(e => e.includes(marker)), `${marker}静默负探针失效`)
    await delay(100)
    for (let i = errors.length - 1; i >= before; i--) if (errors[i].includes(marker)) errors.splice(i, 1)
    check(errors.length === before, `${marker}期间有非预期异常`)
  }
  proof.quietExceptions = true
  for (const owner of ['button', 'toolbar-button', 'anchor', 'menu-trigger']) {
    if (stage(`${owner} 复制剪切粘贴`)) await clipboardCases(owner)
    if (stage(`${owner} 续建便签`)) await noteCase(owner)
  }
  for (const kind of ['input', 'textarea', 'contenteditable', 'text-editing', 'menu', 'select', 'video', 'composition']) {
    if (stage(`${kind} 不被抢`)) await protectedCase(kind)
  }
  went = stage.done()
  await pageBoundary()
  check(!errors.length && !violations.length, '原生边界异常')
}
await run().then(() => finish(), finish)
