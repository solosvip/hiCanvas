// The clipboard check's page in WebKit (#622), run by clipboard-check.mjs in a Node process of its own.
// The page reaches no clipboard: copy and paste go through synthetic ClipboardEvents with a private
// DataTransfer, its own clipboard and execCommand's copy, cut and paste refuse (browserGuard), in its
// children too, and the driver never sends ⌘C, ⌘X or ⌘V (webkit-page.mjs). There is no main process
// whose clipboard would need locking, as Electron's had (its red proof left with it).
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { prepareNodeTextLayout } from '../../server/text-layout.mjs'
import { getShapeTextLayout } from '../../renderer/geometry.js'
import { launchWebKit, newWebKitPage } from '../webkit-page.mjs'
import { externalClipboardCases } from './clipboard-fixture.js'
import { stages } from './native-part.mjs'
import { untilDrawn } from './wait-ready.mjs'

const manifest = JSON.parse(await readFile(process.argv.at(-1), 'utf8'))
const origin = new URL(manifest.url).origin
if (!origin.startsWith('http://127.0.0.1:')) throw new Error('仅允许隔离的本机合成宿主。')
const violations = [], errors = [], samples = [], pasteRequests = [], trapRequests = []
const controlledErrors = [], controlledResponses = []
const externalRequests = []
const guarded = ['browser.clipboard', 'browser.execCommand', 'trusted-copy', 'trusted-cut', 'trusted-paste']
let expectingRuntimeFailure = false
let target, browser, went = null
const check = (value, message) => { if (!value) throw new Error(message) }
const evaluate = code => target.webContents.executeJavaScript(code)
const state = () => evaluate('window.__HICANVAS_RENDERER_PREVIEW__?.getState()')
async function until(predicate) {
  const end = Date.now() + 15000
  while (Date.now() < end) { const value = await state(); if (value?.error) throw new Error(value.error); if (predicate(value)) return value; await delay(20) }
  throw new Error(`剪贴板回归等待超时：${JSON.stringify(await state())}`)
}
const flush = () => evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
async function input(value) { target.webContents.sendInputEvent(value); await flush() }
async function click(x, y) { for (const type of ['mouseMove', 'mouseDown', 'mouseUp']) await input({ type, x, y, button: 'left', clickCount: 1 }) }
async function key(keyCode, modifiers = []) { for (const type of ['keyDown', 'keyUp']) await input({ type, keyCode, modifiers }) }
const mod = process.platform === 'darwin' ? 'meta' : 'control'
const pose = value => value.selectedShapes.map(r => [r.x, r.y])
async function remember(label) { const value = await state(); samples.push({ label, ...value }); return value }
async function event(type, formats = {}) {
  return evaluate(`(()=>{const data=new DataTransfer();for(const [type,text] of Object.entries(${JSON.stringify(formats)}))data.setData(type,text);const event=new ClipboardEvent(${JSON.stringify(type)},{clipboardData:data,bubbles:true,cancelable:true,composed:true});(document.activeElement||document.body).dispatchEvent(event);return{trusted:event.isTrusted,prevented:event.defaultPrevented}})()`)
}
async function open(board) {
  await target.loadURL(`${manifest.url}/?gallery=clipboard&board=${board}&edgeScrolling=0&reduceMotion=1`)
  await untilDrawn(evaluate); target.webContents.focus()
  await evaluate('document.querySelector("#canvas").focus();void 0')
  check(await evaluate('globalThis.__HICANVAS_CLIPBOARD_BOUNDARY__?.check()'), '回归页面的剪贴板守卫未安装。')
}
async function selectBoth() {
  await key('A', [mod])
  return until(s => s.selectedIds.length === 2)
}

const inspectExternal = () => evaluate('window.__HICANVAS_EXTERNAL_CLIPBOARD_PROBE__.inspect()')
async function externalPaste(fixture) {
  const before = await inspectExternal(), stateBefore = await state(), requests = pasteRequests.length, outside = externalRequests.length
  if (fixture.shift) await input({ type: 'keyDown', keyCode: 'Shift', modifiers: ['shift'] })
  const sent = await evaluate(`window.__HICANVAS_EXTERNAL_CLIPBOARD_PROBE__.paste(${JSON.stringify(fixture.name)})`)
  if (fixture.shift) await input({ type: 'keyUp', keyCode: 'Shift' })
  check(!sent.trusted && sent.prevented, `${fixture.name}: 未经过私有合成事件。`)
  const s = await until(value => value.privateClipboard.reads === stateBefore.privateClipboard.reads + 1 && !value.clipboardBusy && !value.submitting)
  const after = await inspectExternal()
  if (fixture.noExternal) check(externalRequests.length === outside, `${fixture.name}: 无联网书签产生外部请求。`)
  check(after.executionCount === 0 && trapRequests.length === 0, `${fixture.name}: HTML执行或资源请求不为零。`)
  if (fixture.rejected || fixture.empty) {
    check(before.signature === after.signature && before.revision === after.revision && pasteRequests.length === requests, `${fixture.name}: 拒绝/全跳过改变了记录、版本或提交。`)
    check(JSON.stringify(s.selectedIds) === JSON.stringify(stateBefore.selectedIds), `${fixture.name}: 拒绝改变了选择。`)
    if (fixture.rejected) check(s.lastError?.message.includes(fixture.rejected) && !s.lastNotice, `${fixture.name}: 错误提示或错误/通知互斥不正确。`)
    else check(!s.lastError && s.lastNotice?.message.includes('没有可导入的内容') && !after.status.includes('操作失败'), `${fixture.name}: 全跳过未显示普通通知。`)
  } else {
    check(after.count === before.count + fixture.count && after.revision !== before.revision && pasteRequests.length === requests + 1, `${fixture.name}: 没有整批一次提交。${s.lastError?.message || ""}`)
    check(s.selectedShapes.length === fixture.count, `${fixture.name}: 新对象未被选择。`)
    if (fixture.shapeType) {
      const shape = s.selectedShapes[0]
      check(shape.type === fixture.shapeType && shape.props.url === fixture.url && JSON.stringify([shape.w, shape.h]) === JSON.stringify(fixture.size), `${fixture.name}: 书签类型、原网址或默认宽高不符。`)
    }
    if (fixture.shown) {
      check(JSON.stringify(after.shown) === JSON.stringify([fixture.shown]), `${fixture.name}：应为 ${fixture.shown}，实为 ${after.shown}`)
      check(after.links.every(attrs => JSON.stringify(attrs) === JSON.stringify({ href: attrs.href, target: '_blank', rel: 'noopener noreferrer nofollow', class: null, title: null })), `${fixture.name}：链接带进了别的属性 ${JSON.stringify(after.links)}`)
      // Centred in the view of 1000 × 700, at least 40 below its top, as wide as the room at most.
      const [bounds] = after.bounds, record = s.selectedShapes[0], blocks = record.props.richText.content
      check(Math.abs(bounds.x + bounds.w / 2 - 500) < 1e-6 && Math.abs(bounds.y + bounds.h / 2 - 350) < 1e-6 && bounds.w <= 900, `${fixture.name}：落点或宽度不符 ${JSON.stringify(bounds)}`)
      check(record.parentId === 'page:page' && record.props.textAlign === (record.props.autoSize && blocks.length === 1 && ['paragraph', 'heading'].includes(blocks[0].type) && !fixture.shown.includes('br()') ? 'middle' : 'start'), `${fixture.name}：对齐不符 ${record.props.textAlign}`)
      check(JSON.stringify(getShapeTextLayout(record)) === JSON.stringify(after.layouts[0]), `${fixture.name}：Node 与浏览器的断行、宽高不同`)
    }
    if (fixture.text !== undefined) check(JSON.stringify(after.selectedText) === JSON.stringify([fixture.text]), `${fixture.name}: 正文/段落不匹配。`)
    if (fixture.marks) {
      const runs = s.selectedShapes[0].props.richText.content[0].content.filter(node => node.marks?.length).map(node => [node.text, node.marks.map(mark => mark.type)])
      check(JSON.stringify(runs) === JSON.stringify([['B', ['bold']], ['I', ['bold', 'italic']]]), '粗体斜体在真实浏览器中丢失。')
    }
    if (fixture.poses) s.selectedShapes.forEach((r, i) => {
      check(r.parentId === 'page:page', 'Excalidraw错误进入框/组。')
      for (const [actual, expected] of [[r.x, fixture.poses[i][0]], [r.y, fixture.poses[i][1]], [r.rotation, fixture.poses[i][2]]]) check(Math.abs(actual - expected) < 1e-8, `旋转落点不匹配 ${actual} != ${expected}`)
    })
    check(!s.lastError, `${fixture.name}: 成功导入走了错误通道。`)
  }
  if (fixture.notice) {
    // Once in the cloud this failed with nothing to tell which half (#698): say what was there.
    const seen = JSON.stringify({ notice: s.lastNotice, error: s.lastError?.message ?? null, status: after.status, bookmarkJobs: s.bookmarkJobs })
    check(s.lastNotice?.source === 'clipboard' && !after.status.includes('操作失败'), `${fixture.name}: 缺少独立汇总通知。看到的是 ${seen}`)
  }
  samples.push({ label: fixture.name, before, after, pasteRequests: pasteRequests.length - requests, lastNotice: s.lastNotice, lastError: s.lastError })
  return { before, after, state: s }
}

const shots = ['html-marks', 'excal-convert-skip', 'format-seven', 'format-blocks', 'format-right-to-left', 'format-long', 'format-code-block']
// The middle of the button that has pastes go to the pointer.
const atPointerButton = () => evaluate(`(()=>{const r=document.querySelector('[data-selection-action=paste-at-cursor]').getBoundingClientRect()
  return{x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`)
// Copied, cut and pasted on the board, and onto another one.
async function ownSmoke() {
  await open('source')
  let before = await selectBoth(), dispatched = await event('copy')
  check(!dispatched.trusted && dispatched.prevented, '复制必须经过合成ClipboardEvent边界。')
  let s = await until(s => !s.clipboardBusy && s.privateClipboard.writes === 1)
  check(s.revision === before.revision, '复制改了画板版本。')
  const formats = s.privateClipboard.formats
  for (let i = 0; i < 2; i++) {
    const revision = s.revision
    await event('paste', formats); s = await until(s => !s.clipboardBusy && !s.submitting && s.revision !== revision)
    check(JSON.stringify(pose(s)) === '[[100,160],[340,260]]', '默认/重复粘贴没有原位重叠。')
  }
  await remember('repeat-original-position')
  let revision = s.revision; await key('Z', [mod]); s = await until(s => s.revision !== revision && !s.submitting && s.renderedShapes === 4)
  check(s.renderedShapes === 4, '一次撤销没有移除整次两项粘贴。')
  revision = s.revision; await key('Z', [mod, 'shift']); await until(s => s.revision !== revision && !s.submitting)
  const button = await atPointerButton()
  await click(button.x, button.y); await until(s => s.pasteAtCursor)
  await input({ type: 'mouseMove', x: 800, y: 550 })
  revision = (await state()).revision; await event('paste', formats)
  s = await until(s => s.revision !== revision && !s.clipboardBusy && !s.submitting)
  check(JSON.stringify(pose(s)) === '[[640,440],[880,540]]', '光标偏好没有把整体中心放在指针处。')
  await remember('cursor-preference-native-button')
  await evaluate(`(()=>{const e=document.createElement('input');e.id='clipboard-input'
    e.style='position:fixed;left:20px;top:500px;z-index:20;width:200px;height:44px';document.body.append(e)})();void 0`)
  await click(70, 520); before = await remember('native-form-focused')
  check(await evaluate('document.activeElement?.id === "clipboard-input"'), `原生点击没有聚焦表单：${JSON.stringify(before.inputContext)}`)
  check(before.inputContext.owner === 'form', `表单焦点没有转交输入归属：${JSON.stringify(before.inputContext)}`)
  for (const type of ['copy', 'cut', 'paste']) check(!(await event(type, formats)).prevented, '表单中的剪贴板事件被画布截获。')
  s = await state(); check(JSON.stringify(s.privateClipboard) === JSON.stringify(before.privateClipboard) && s.revision === before.revision, '表单触发了剪贴板IO或修改。')
  await evaluate(`document.querySelector('#canvas').focus()
    document.querySelector('#canvas').dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));void 0`)
  for (const type of ['copy', 'cut', 'paste']) check(!(await event(type, formats)).prevented, '组字中截获了剪贴板事件。')
  await evaluate('document.querySelector("#canvas").dispatchEvent(new CompositionEvent("compositionend",{bubbles:true}));void 0')
  await remember('native-form-focus-synthetic-composition-no-io')
  before = await state(); await event('cut')
  s = await until(s => !s.clipboardBusy && !s.submitting && s.revision !== before.revision && s.renderedShapes === before.renderedShapes - 2)
  check(!s.selectedIds.length && s.renderedShapes === before.renderedShapes - 2, '剪切没有删除一次选择。')
  await key('Z', [mod]); await until(s => s.renderedShapes === before.renderedShapes && !s.submitting)
  await writeFile(join(manifest.output, 'clipboard-source.png'), (await target.webContents.capturePage()).toPNG())
  await open('target'); revision = (await state()).revision
  // Canonical records arrive before the renderer's next frame. Require the
  // actual DOM count too, rather than mistaking a committed receipt for paint.
  await event('paste', formats); s = await until(s => !s.clipboardBusy && !s.submitting && s.revision !== revision && s.renderedShapes === 2)
  samples.push({ label: 'cross-board-receipt', ...s })
  check(JSON.stringify(pose(s)) === '[[100,160],[340,260]]' && s.renderedShapes === 2,
    `跨板没有保留内容和世界落点：${JSON.stringify({ pose: pose(s), rendered: s.renderedShapes, selected: s.selectedIds })}`)
  await remember('cross-board'); await open('target')
  check((await until(s => s.renderedShapes === 2)).renderedShapes === 2, '刷新后粘贴丢失。')
  await writeFile(join(manifest.output, 'clipboard-target.png'), (await target.webContents.capturePage()).toPNG())
  filled = true
}

// The board pasted into: the two shapes of the other one, copied and pasted there, both selected. The first stage that
// needs it in a share fills it, and leaves it so for the next.
let filled = false
async function openFilled() {
  if (!filled) {
    await open('source')
    await selectBoth()
    await event('copy')
    const { privateClipboard: { formats } } = await until(s => !s.clipboardBusy && s.privateClipboard.writes === 1)
    await open('target')
    await event('paste', formats)
    await until(s => !s.clipboardBusy && !s.submitting && s.renderedShapes === 2)
    filled = true
  }
  await open('target')
  await selectBoth()
}
async function failCommit() {
  const before = await inspectExternal(), responses = controlledResponses.length, errorCount = controlledErrors.length
  expectingRuntimeFailure = true
  try {
    const result = await evaluate('window.__HICANVAS_EXTERNAL_CLIPBOARD_PROBE__.failCommit()')
    await flush()
    const after = await inspectExternal()
    check(result.runtimeError && (await state()).lastError && after.signature === before.signature && after.revision === before.revision,
      '受控提交失败没有留下真实runtime错误或修改了画板。')
    check(controlledResponses.length === responses + 1 && controlledResponses.at(-1).status === 400, '未收到本次合成update的确切400回执。')
    check(controlledErrors.slice(errorCount).every(error => error.url === controlledResponses.at(-1).url), '受控错误不是本次提交请求。')
  } finally { expectingRuntimeFailure = false }
}
// What the page says when a save fails, when all of a paste is skipped, and after a copy that worked.
async function noticesSmoke(cases) {
  await openFilled()
  await failCommit()
  await externalPaste(cases.find(item => item.name === 'excal-all-skipped'))
  check((await inspectExternal()).runtimeError, '显示层不应篡改runtime错误状态。')
  await failCommit()
  const writes = (await state()).privateClipboard.writes
  check((await event('copy')).prevented, '受控失败后复制未接管。')
  await until(s => !s.clipboardBusy && s.privateClipboard.writes === writes + 1)
  check(!(await state()).lastError && !(await inspectExternal()).status.includes('操作失败'), '成功复制被旧runtime错误遮住。')
  await externalPaste(cases.find(item => item.name === 'excal-all-skipped'))
  // Exercise the real host feedback callback with a synthetic error, then a
  // native hover refresh. This is a display-lifecycle test, not a network test.
  await evaluate('window.__HICANVAS_EXTERNAL_CLIPBOARD_PROBE__.reportHostError()')
  await input({ type: 'mouseMove', x: 120, y: 180 })
  check((await inspectExternal()).status.includes('Synthetic host feedback failure'), '持续存在的旧通知清掉了新宿主错误。')
}
// Pasted, taken back, done again and taken back, so that the next begins with the board as it was.
async function caseSmoke(fixture, cases) {
  const { before, after } = await externalPaste(fixture)
  if (fixture.rejected || fixture.empty) return
  if (shots.includes(fixture.name)) {
    const camera = (await state()).camera
    if (fixture.name === 'html-marks') await evaluate('window.__HICANVAS_RENDERER_PREVIEW__.resetCamera({x:160,y:140,z:1})')
    await flush()
    await writeFile(join(manifest.output, `${fixture.name}.png`), (await target.webContents.capturePage()).toPNG())
    if (fixture.name === 'html-marks') await evaluate(`window.__HICANVAS_RENDERER_PREVIEW__.resetCamera(${JSON.stringify(camera)})`)
  }
  let revision = after.revision
  await key('Z', [mod]); await until(s => !s.submitting && s.revision !== revision)
  check((await inspectExternal()).signature === before.signature, `${fixture.name}: 一次原生撤销没恢复整板。`)
  if (fixture.name === 'html-marks') {
    // Rejected/empty pastes must preserve an existing redo branch too.
    await externalPaste(cases.find(item => item.name === 'excal-bad-json'))
    await externalPaste(cases.find(item => item.name === 'excal-all-skipped'))
  }
  revision = (await state()).revision
  await key('Z', [mod, 'shift']); await until(s => !s.submitting && s.revision !== revision)
  check((await inspectExternal()).signature === after.signature, `${fixture.name}: 拒绝后重做分支或内容丢失。`)
  revision = (await state()).revision
  await key('Z', [mod]); await until(s => !s.submitting && s.revision !== revision)
  check((await inspectExternal()).signature === before.signature, `${fixture.name}: 下一夹具前未恢复初态。`)
}
// Into a group gone into, at the pointer, with the board moved and zoomed out. It leaves the board changed: last.
async function containersSmoke(cases) {
  await openFilled()
  await evaluate('window.__HICANVAS_EXTERNAL_CLIPBOARD_PROBE__.prepareContainers()')
  await click(120, 120); await delay(430); await click(120, 120)
  await until(s => s.focusedGroupId === 'shape:external-group')
  const button = await atPointerButton()
  if (!(await state()).pasteAtCursor) await click(button.x, button.y)
  await input({ type: 'mouseMove', x: 700, y: 420 })
  const rotation = cases.find(item => item.name === 'excal-rotation')
  await externalPaste(rotation)
  await evaluate('window.__HICANVAS_RENDERER_PREVIEW__.resetCamera({x:-200,y:-100,z:.5})')
  await externalPaste({ ...rotation, poses: rotation.poses.map(([x, y, angle]) => [x + 700, y + 450, angle]) })
}
// How many of the cases go in a stage: a few seconds of them.
const together = 12
async function externalSmoke(stage) {
  const cases = externalClipboardCases(origin)
  if (stage('保存失败、全跳过和复制后的提示')) await noticesSmoke(cases)
  for (let first = 0; first < cases.length; first += together) {
    if (stage(`从别处粘贴，从第 ${first + 1} 样起`)) {
      await openFilled()
      for (const fixture of cases.slice(first, first + together)) await caseSmoke(fixture, cases)
    }
  }
  if (stage('粘贴进组里、按指针粘贴')) await containersSmoke(cases)
}

function browserGuard() {
  const violation = path => { globalThis.__clipboardViolation(path); throw new Error(`SYSTEM_CLIPBOARD_FORBIDDEN:${path}`) }
  const getter = () => violation('browser.clipboard')
  Object.defineProperty(Navigator.prototype, 'clipboard', { configurable: false, get: getter })
  Object.defineProperty(navigator, 'clipboard', { configurable: false, get: getter })
  const original = Document.prototype.execCommand
  const exec = function (command, ...args) { if (['copy', 'cut', 'paste'].includes(String(command).toLowerCase())) return violation('browser.execCommand'); return original.call(this, command, ...args) }
  Object.defineProperty(Document.prototype, 'execCommand', { configurable: false, writable: false, value: exec })
  // Red probes only call these stubs after checking exact function identities.
  Object.defineProperty(globalThis, '__HICANVAS_CLIPBOARD_BOUNDARY__', { configurable: false, value: Object.freeze({
    check() {
      const own = Object.getOwnPropertyDescriptor(navigator, 'clipboard'), prototype = Object.getOwnPropertyDescriptor(Navigator.prototype, 'clipboard'), command = Object.getOwnPropertyDescriptor(Document.prototype, 'execCommand')
      return own?.get === getter && own.configurable === false && prototype?.get === getter && prototype.configurable === false && command?.value === exec && command.configurable === false && command.writable === false
    },
  }) })
  for (const type of ['copy', 'cut', 'paste']) document.addEventListener(type, event => { if (event.isTrusted) { event.preventDefault(); event.stopImmediatePropagation(); violation(`trusted-${type}`) } }, true)
}
async function run() {
  browser = await launchWebKit()
  // 1000 by 700, its own storage, no permissions (WebKit gives none unless asked); the page Playwright
  // opens has the focus, so pointer clicks move it as the host's focus routing expects.
  const opened = await newWebKitPage(browser, { width: 1000, height: 700 }), page = opened.playwright
  target = { webContents: opened.page, loadURL: url => opened.page.loadURL(url) }
  const contents = opened.page
  // What the page says in error, and what it throws (the driver passes both on as errors). WebKit's own
  // line for an answer of 400 or more stays out of it (webkit-page.mjs): the answer is counted below.
  contents.on('console-message', details => { if (details.level === 'error') errors.push(details.message) })
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  // Requests: the preview's own, its socket and data only; a trap in pasted HTML must never be asked for.
  await opened.context.route(() => true, route => {
    const request = route.request(), url = new URL(request.url())
    const allowed = url.origin === origin || url.protocol === 'ws:' && url.host === new URL(origin).host || ['data:', 'blob:', 'about:'].includes(url.protocol)
    if (request.method() === 'POST' && url.pathname === '/api/canvas/clipboard/paste') pasteRequests.push({ url: request.url(), method: request.method() })
    if (url.pathname.includes('__clipboard_trap__')) { trapRequests.push({ url: request.url(), type: request.resourceType() }); return route.abort() }
    if (!allowed) { externalRequests.push(request.url()); errors.push(`Unexpected network: ${request.url()}`); return route.abort() }
    return route.continue()
  })
  page.on('response', response => {
    const url = new URL(response.url())
    if (expectingRuntimeFailure && response.request().method() === 'POST' && url.origin === origin && url.pathname === '/api/canvas/operations') {
      controlledResponses.push({ url: response.url(), status: response.status() })
    }
  })
  await opened.context.exposeBinding('__clipboardViolation', (_source, path) => { violations.push(path) })
  await opened.context.addInitScript(`(${browserGuard.toString()})();`)
  if (manifest.mode !== 'smoke') await open('source')
  if (manifest.mode === 'browser-red') { await evaluate('(()=>{if(!globalThis.__HICANVAS_CLIPBOARD_BOUNDARY__?.check())throw new Error("Missing own browser guard");return navigator.clipboard})()'); throw new Error('浏览器守卫没有报错。') }
  if (manifest.mode === 'frame-red') { await evaluate('(async()=>{const f=document.createElement("iframe");await new Promise(r=>{f.onload=r;f.src="about:blank";document.body.append(f)});if(!f.contentWindow.__HICANVAS_CLIPBOARD_BOUNDARY__?.check())throw new Error("Missing own child guard");f.contentWindow.document.execCommand("copy")})()'); throw new Error('子框守卫没有报错。') }
  prepareNodeTextLayout()
  const stage = stages('clipboard')
  if (stage('在画板里复制、剪切和粘贴')) await ownSmoke()
  await externalSmoke(stage)
  went = stage.done()
  check(!violations.length && !errors.length, JSON.stringify({ violations, errors }))
  check(await evaluate('globalThis.__HICANVAS_CLIPBOARD_BOUNDARY__?.check()'), '剪贴板守卫被替换。')
}
const boundary = 'synthetic ClipboardEvent/private DataTransfer; WebKit page with the focus, its pointers, modifiers, '
  + 'preference button and form click; system clipboard never used'
async function main() {
  try {
    await run()
    const report = { ok: true, mode: manifest.mode, fingerprint: manifest.fingerprint, pid: process.pid, boundary, samples, guarded, violations, errors }
    const requests = { controlledErrors, controlledResponses, pasteRequests, trapRequests }
    await writeFile(manifest.result, JSON.stringify({ ...report, ...requests, stages: went, runtime: process.versions }, null, 2))
    return 0
  } catch (error) {
    // A red proof's refusal reaches the page's binding before its throw reaches here, but is told after.
    const end = Date.now() + 2000
    while (manifest.mode !== 'smoke' && !violations.length && Date.now() < end) await delay(20)
    const said = [...errors, String(error.stack || error)]
    const report = { ok: false, mode: manifest.mode, fingerprint: manifest.fingerprint, pid: process.pid, guarded, violations, errors: said }
    await writeFile(manifest.result, JSON.stringify({ ...report, samples, controlledErrors, controlledResponses, pasteRequests, trapRequests }, null, 2))
    return 1
  } finally { await browser?.close().catch(() => {}) }
}
process.exit(await main())
