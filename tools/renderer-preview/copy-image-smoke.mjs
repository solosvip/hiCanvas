import { app, clipboard, dialog, shell, net as electronNet, nativeImage } from 'electron'
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import tls from 'node:tls'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'

const check = (condition, message) => { if (!condition) throw new Error(message) }
const lock = (object, name, value) => Object.defineProperty(object, name, { value, configurable: false, writable: false })
function functions(object) {
  const names = new Set()
  for (let p = object; p && p !== Object.prototype; p = Object.getPrototypeOf(p)) for (const name of Object.getOwnPropertyNames(p)) if (name !== 'constructor' && typeof Object.getOwnPropertyDescriptor(p, name)?.value === 'function') names.add(name)
  return [...names]
}

// This is serialized before page scripts in every renderer target. The only
// writes go into private memory; no original browser clipboard getter is read.
// The print suite records one kind of frame (its exact sandbox, which no other
// frame has) instead of denying it; every other print stays denied.
function pageBoundary(printSandbox) {
  if (window.__COPY_IMAGE_BOUNDARY__) return
  const send = globalThis.__copyImageBoundary
  const record = name => send(JSON.stringify({ denied: name }))
  const denied = name => { record(name); throw new Error(`COPY_IMAGE_DENIED:${name}`) }
  const set = (object, name, value) => Object.defineProperty(object, name, { value, configurable: false, writable: false })
  const writes = [], keys = []
  let fault = null, held = false, release
  const bytes = async blob => {
    const value = new Uint8Array(await blob.arrayBuffer()); let binary = ''
    for (let offset = 0; offset < value.length; offset += 8192) binary += String.fromCharCode(...value.subarray(offset, offset + 8192))
    return { type: blob.type, bytes: value.length, base64: btoa(binary) }
  }
  async function write(items, text) {
    const row = { method: text === undefined ? 'write' : 'writeText', completed: false, items: [] }; writes.push(row)
    if (text !== undefined) row.items.push({ types: ['text/plain'], blobs: [await bytes(new Blob([text], { type: 'text/plain' }))] })
    else for (const item of items) {
      const blobs = []; for (const type of item.types) blobs.push(await bytes(await item.getType(type)))
      row.items.push({ types: [...item.types], blobs })
    }
    if (fault) throw new DOMException('synthetic clipboard rejection', fault)
    if (held) await new Promise(resolve => { release = resolve })
    row.completed = true
  }
  const memory = Object.freeze({ read: () => denied('browser.read'), readText: () => denied('browser.readText'), write: items => write(items), writeText: text => write(null, text) })
  Object.defineProperty(Navigator.prototype, 'clipboard', { configurable: false, get: () => memory }); set(navigator, 'clipboard', memory)
  const original = Document.prototype.execCommand
  set(Document.prototype, 'execCommand', function (name, ...args) { return /^(copy|cut|paste)$/i.test(name) ? denied(`exec.${name}`) : original.call(this, name, ...args) })
  // A throw inside a listener never reaches the caller; it only becomes an
  // unrelated uncaught error. Listeners cancel the event and report the denial.
  for (const type of ['copy', 'cut', 'paste']) document.addEventListener(type, event => { if (event.isTrusted) { event.preventDefault(); event.stopImmediatePropagation(); record(`trusted.${type}`) } }, true)
  const recorded = printSandbox && location.href === 'about:srcdoc' && window.frameElement?.getAttribute('sandbox') === printSandbox
  for (const name of [...recorded ? [] : ['print'], 'alert', 'confirm', 'prompt', 'open', 'showOpenFilePicker', 'showSaveFilePicker', 'showDirectoryPicker', 'Worker', 'SharedWorker']) set(window, name, function () { return denied(`window.${name}`) })
  if (typeof HTMLInputElement.prototype.showPicker === 'function') set(HTMLInputElement.prototype, 'showPicker', () => denied('file-picker'))
  document.addEventListener('click', event => {
    if (event.target?.closest?.('a[download],input[type=file]')) { event.preventDefault(); event.stopImmediatePropagation(); record('file-or-download') }
  }, true)
  addEventListener('keydown', event => keys.push({ key: event.key, repeat: event.repeat, trusted: event.isTrusted, composing: event.isComposing }), true)
  addEventListener('error', event => send(JSON.stringify({ error: event.message })))
  addEventListener('unhandledrejection', event => send(JSON.stringify({ error: String(event.reason) })))
  set(window, '__COPY_IMAGE_BOUNDARY__', Object.freeze({
    intact: () => navigator.clipboard === memory && Object.getOwnPropertyDescriptor(navigator, 'clipboard')?.value === memory,
    inspect: () => structuredClone({ writes, keys }),
    configure(value = {}) { fault = value.fault || null; held = !!value.hold },
    release() { held = false; release?.(); release = null },
  }))
  send(JSON.stringify({ ready: true, url: location.href }))
}

export async function prepareCopyImageProbe({ createWindow, errors, manifest, printSandbox = null }) {
  const blocked = [], frames = [], proof = [], pending = new Set()
  const denied = name => { blocked.push(name); throw new Error(`COPY_IMAGE_DENIED:${name}`) }
  const block = (object, prefix, names = functions(object)) => { for (const name of names) lock(object, name, () => denied(`${prefix}.${name}`)) }
  block(clipboard, 'clipboard'); block(dialog, 'dialog'); block(shell, 'shell', ['openExternal', 'openPath', 'showItemInFolder'])
  block(electronNet, 'electronNet', ['request', 'fetch']); block(globalThis, 'node', ['fetch'])
  block(http, 'http', ['request', 'get']); block(https, 'https', ['request', 'get']); block(net, 'net', ['connect', 'createConnection']); block(net.Socket.prototype, 'socket', ['connect']); block(tls, 'tls', ['connect'])
  // Never continue to product input after a silently escaped async failure.
  const fatal = error => { void writeFile(join(manifest.output, 'fatal.json'), JSON.stringify({ error: String(error?.stack || error), blocked, errors, frames })).finally(() => app.exit(1)) }
  process.on('uncaughtException', fatal); process.on('unhandledRejection', fatal)
  for (const [label, run] of [['native-clipboard', () => clipboard.readText()], ['native-dialog', () => dialog.showErrorBox('synthetic', 'synthetic')], ['native-open', () => shell.openExternal('https://copy-denied.invalid')], ['native-network', () => globalThis.fetch('https://copy-denied.invalid')]]) {
    const before = blocked.length; try { run() } catch (error) { check(error.message.startsWith('COPY_IMAGE_DENIED:'), label) }
    check(blocked.length === before + 1, `${label} did not reach a deny stub`); proof.push({ label, denied: blocked.pop() })
  }
  const window = createWindow('copy-image'), wc = window.webContents, debug = wc.debugger
  block(wc, 'webContents', ['copy', 'cut', 'paste', 'pasteAndMatchStyle', 'copyImageAt', 'print', 'printToPDF'])
  for (const name of ['copy', 'print']) { const before = blocked.length; try { wc[name]() } catch {} check(blocked.length === before + 1, `native ${name} guard missing`); proof.push({ label: name, denied: blocked.pop() }) }
  wc.on('context-menu', event => event.preventDefault())
  wc.on('before-input-event', (event, input) => {
    if ((input.meta || input.control) && ['c', 'x', 'v'].includes(input.key.toLowerCase()) && !(input.key.toLowerCase() === 'c' && input.shift && !input.alt)) event.preventDefault()
  })
  wc.on('will-navigate', (event, url) => { event.preventDefault(); blocked.push(`navigation:${url}`) })
  wc.session.on('will-download', (event, item) => { event.preventDefault(); item.cancel(); blocked.push('native-download') })
  const origin = new URL(manifest.url).origin, port = new URL(origin).port
  wc.session.webRequest.onBeforeRequest((details, callback) => {
    let allowed = false
    try { const url = new URL(details.url); allowed = ['data:', 'blob:', 'about:'].includes(url.protocol) || ['127.0.0.1', 'localhost'].includes(url.hostname) && url.port === port && ['http:', 'ws:'].includes(url.protocol) } catch {}
    callback({ cancel: !allowed }); if (!allowed) blocked.push(`network:${details.url}`)
  })
  await window.loadURL('about:blank'); debug.attach('1.3')
  async function setup(sessionId) {
    const send = (method, params = {}) => debug.sendCommand(method, params, sessionId)
    await send('Runtime.enable'); await send('Page.enable'); await send('Runtime.addBinding', { name: '__copyImageBoundary' })
    const source = `try{(${pageBoundary.toString()})(${JSON.stringify(printSandbox)})}catch(error){__copyImageBoundary(JSON.stringify({error:'boundary installation:'+error}));window.stop();throw error}`
    const registered = await send('Page.addScriptToEvaluateOnNewDocument', { source, runImmediately: true })
    await send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true, filter: [{ type: 'iframe' }, { exclude: true }] })
    if (sessionId) { check(registered.identifier, 'Child boundary not registered'); await send('Runtime.runIfWaitingForDebugger'); frames.find(row => row.id === sessionId).resumed = true }
  }
  debug.on('message', (_event, method, params, sessionId) => {
    if (method === 'Target.attachedToTarget') {
      frames.push({ id: params.sessionId, ready: false, resumed: false }); pending.add(params.sessionId)
      void setup(params.sessionId).then(() => pending.delete(params.sessionId)).catch(error => { errors.push(error.message); if (!window.isDestroyed()) window.destroy() })
    }
    if (method === 'Runtime.bindingCalled' && params.name === '__copyImageBoundary') {
      const value = JSON.parse(params.payload)
      if (value.denied) blocked.push(value.denied)
      if (value.error) errors.push(value.error)
      if (value.ready && sessionId) { const row = frames.find(row => row.id === sessionId); if (row) { row.ready = true; row.url = value.url } }
    }
  })
  await setup(); await debug.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true })
  const evaluate = code => wc.executeJavaScript(code)
  const wait = async condition => { const end = Date.now() + 10000; while (!await condition()) { check(Date.now() < end, 'Boundary proof timed out'); await delay(20) } }
  await window.loadURL(`${origin}/__export_guard`)
  check(await evaluate('__COPY_IMAGE_BOUNDARY__.intact()'), 'Private browser clipboard not installed')
  for (const [label, code] of [['browser-read', 'navigator.clipboard.read()'], ['browser-readText', 'navigator.clipboard.readText()'], ['exec-copy', "document.execCommand('copy')"], ['print', 'print()'], ['dialog', "alert('synthetic')"], ['open', "open('https://copy-denied.invalid')"], ['file', 'showOpenFilePicker()'], ['worker', "new Worker('data:text/javascript,0')"], ['download', "(()=>{const a=document.createElement('a');a.download='synthetic';a.href='data:text/plain,no';document.body.append(a);try{a.click()}finally{a.remove()}})()"]]) {
    const before = blocked.length
    await evaluate(`(()=>{try{${code}}catch(error){if(!String(error).includes('COPY_IMAGE_DENIED:'))throw error}return true})()`)
    await wait(() => blocked.length > before); check(blocked.length === before + 1, `${label} guard count`); proof.push({ label, denied: blocked.pop() })
  }
  for (const host of ['127.0.0.1', 'localhost']) {
    const before = blocked.length
    await evaluate(`new Promise(resolve=>{const f=document.createElement('iframe');f.src=${JSON.stringify(origin.replace('127.0.0.1', host) + '/__export_guard')};f.onload=()=>resolve(true);document.body.append(f)})`)
    const probe = `(()=>{try{navigator.clipboard.readText()}catch(error){if(!String(error).includes('COPY_IMAGE_DENIED:'))throw error}return __COPY_IMAGE_BOUNDARY__.intact()})()`
    if (host === '127.0.0.1') check(await evaluate(`document.querySelector('iframe').contentWindow.eval(${JSON.stringify(probe)})`), 'Same-origin child guard missing')
    else {
      await wait(() => !pending.size && frames.some(row => row.ready && row.resumed && row.url.includes('localhost')))
      const frame = frames.findLast(row => row.ready && row.url.includes('localhost'))
      const value = await debug.sendCommand('Runtime.evaluate', { expression: probe, returnByValue: true }, frame.id)
      check(value.result.value === true, 'Cross-origin child boundary missing')
    }
    await wait(() => blocked.length > before); proof.push({ label: `${host}-child-read`, denied: blocked.pop() })
    await evaluate('document.querySelectorAll("iframe").forEach(f=>f.remove());true')
  }
  const errorStart = errors.length
  await evaluate("setTimeout(()=>{throw Error('COPY_IMAGE_UNCAUGHT_PROOF')},0);Promise.reject(Error('COPY_IMAGE_REJECTION_PROOF'));true")
  await wait(() => errors.some(row => row.includes('COPY_IMAGE_UNCAUGHT_PROOF')) && errors.some(row => row.includes('COPY_IMAGE_REJECTION_PROOF')))
  const expected = errors.splice(errorStart); check(expected.every(row => /COPY_IMAGE_(UNCAUGHT|REJECTION)_PROOF/.test(row)), 'Unexpected proof error'); proof.push({ label: 'async-errors', errors: expected })
  await evaluate("navigator.clipboard.writeText('<svg xmlns=\"http://www.w3.org/2000/svg\"/>').then(()=>true)")
  await evaluate("navigator.clipboard.write([new ClipboardItem({'image/png':new Blob([new Uint8Array([137,80,78,71,13,10,26,10])],{type:'image/png'})})]).then(()=>true)")
  const positive = await evaluate('__COPY_IMAGE_BOUNDARY__.inspect()')
  check(positive.writes.length === 2 && positive.writes.every(row => row.completed && row.items[0].blobs[0].bytes), 'Private write positive failed')
  proof.push({ label: 'private-writes', writes: positive.writes })
  check(!blocked.length && !errors.length && !pending.size, 'Boundary proof left unexpected failures')
  await writeFile(join(manifest.output, 'guard-proof.json'), JSON.stringify({ proof, frames }, null, 2))
  return { window, blocked, frames, proof, pending }
}

export async function copyImageSmoke(window, output, prepared, url) {
  const wc = window.webContents, evaluate = code => wc.executeJavaScript(code), stages = []
  const state = () => evaluate('globalThis.__HICANVAS_RENDERER_PREVIEW__?.getState()')
  const outputState = () => evaluate('__HICANVAS_EXPORT_PROBE__.inspect()')
  const memory = () => evaluate('__COPY_IMAGE_BOUNDARY__.inspect()')
  const flush = () => evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
  const until = async (condition, label) => { const end = Date.now() + 15000; while (!await condition()) { check(!prepared.blocked.length, JSON.stringify(prepared.blocked)); check(Date.now() < end, `Copy image timed out: ${label}`); await delay(20) } }
  async function click(selector) {
    const point = await evaluate(`(()=>{const b=document.querySelector(${JSON.stringify(selector)}),r=b?.getBoundingClientRect();if(!b||b.disabled||!r.width||!r.height)throw Error('Unavailable control: '+${JSON.stringify(selector)});return{x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`)
    await pointClick(point)
  }
  async function pointClick(point, button = 'left') { for (const type of ['mouseMove', 'mouseDown', 'mouseUp']) wc.sendInputEvent({ type, ...point, button, clickCount: 1 }); await flush() }
  async function key(keyCode, modifiers = [], type) {
    if (type) wc.sendInputEvent({ type, keyCode, modifiers })
    else { wc.sendInputEvent({ type: 'keyDown', keyCode, modifiers }); if (keyCode === 'Enter') wc.sendInputEvent({ type: 'char', keyCode: '\r', modifiers }); wc.sendInputEvent({ type: 'keyUp', keyCode, modifiers }) }
    await flush()
  }
  const mod = process.platform === 'darwin' ? 'meta' : 'control'
  async function record(label) {
    const row = { label, state: await state(), output: await outputState(), memory: await memory() }; stages.push(row)
    await writeFile(join(output, 'native-stages.json'), JSON.stringify({ stages, frames: prepared.frames }, null, 2)); return row
  }
  async function copy(format, context = false, keyboard = false) {
    const before = (await memory()).writes.length
    if (keyboard) await key('C', [mod, 'shift'])
    else {
      if (context) await pointClick({ x: 300, y: 280 }, 'right'); else await click('[data-copy-image=edit]')
      await click('[data-copy-image=open]'); await click(`[data-copy-image=copy-as-${format}]`)
    }
    await until(async () => (await memory()).writes.length === before + 1 && !(await outputState()).busy, `${format} completion`)
    check((await outputState()).message.startsWith('复制完成'), 'Success was not reported after the private write')
    const row = (await memory()).writes.at(-1), blob = row.items[0].blobs[0], bytes = Buffer.from(blob.base64, 'base64')
    check(row.completed && row.items.length === 1 && bytes.length === blob.bytes, 'Incomplete private bytes')
    check(JSON.stringify(row.items[0].types) === JSON.stringify([format === 'svg' ? 'text/plain' : 'image/png']), 'Unexpected clipboard MIME')
    if (format === 'svg') check(bytes.toString().startsWith('<svg') && bytes.toString().endsWith('</svg>'), 'Incomplete SVG text')
    else check(bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), 'PNG signature missing')
    await writeFile(join(output, `copy-${stages.length}.${format}`), bytes)
    return { row, bytes, sha256: createHash('sha256').update(bytes).digest('hex') }
  }
  const initial = await state()
  await pointClick({ x: 230, y: 265 }); await until(async () => (await state()).selectedIds.length === 1, 'selection')
  const svg = await copy('svg'); check(/width="204"/.test(svg.bytes.toString()), 'Selection SVG unexpectedly included the other object'); await record('menu-svg-selection')
  await copy('png', true); await record('context-png-selection')
  const beforeKey = (await memory()).writes.length
  await key('C', [mod, 'shift'], 'keyDown'); await key('C', [mod, 'shift', 'isautorepeat'], 'keyDown'); await key('C', [mod, 'shift'], 'keyUp')
  await until(async () => (await memory()).writes.length === beforeKey + 1 && !(await outputState()).busy, 'native shortcut')
  await key('C', [mod, 'shift'], 'keyUp'); await key('C', [mod, 'alt'])
  const repeated = await record('native-shortcut-repeat')
  check(repeated.memory.writes.length === beforeKey + 1 && repeated.memory.keys.some(key => key.repeat && key.trusted), 'Repeat/keyup/wrong modifiers wrote more than once or repeat premise missing')
  for (const [tag, attributes] of [['input', ''], ['select', '<option>x</option>'], ['div', '']]) {
    await evaluate(`(()=>{const e=document.createElement(${JSON.stringify(tag)});e.id='copy-focus';e.innerHTML=${JSON.stringify(attributes)};${tag === 'div' ? "e.contentEditable='true'" : ''};document.body.append(e);e.focus();return true})()`)
    const count = (await memory()).writes.length; await key('C', [mod, 'shift']); check((await memory()).writes.length === count, `${tag} focus copied an image`)
    await evaluate('document.querySelector("#copy-focus").remove();true'); await pointClick({ x: 230, y: 265 })
  }
  await click('[data-copy-image=edit]'); const menuCount = (await memory()).writes.length
  await key('C', [mod, 'shift']); check((await memory()).writes.length === menuCount, 'Expanded menu shortcut leaked'); await key('Escape')
  await click('[data-copy-image=edit]'); await key('Enter'); await key('Enter')
  await until(async () => (await memory()).writes.length === menuCount + 1 && !(await outputState()).busy, 'keyboard menu')
  await record('focus-and-keyboard-menu')
  await pointClick({ x: 230, y: 265 }); await click('[data-export=background]')
  const transparent = await copy('png', false, true), image = nativeImage.createFromBuffer(transparent.bytes)
  check(image.getSize().width === 408 && image.getSize().height === 208 && image.toBitmap()[3] === 0, 'Transparent PNG dimensions/corner incorrect')
  await record('transparent-png'); await click('[data-export=background]')
  // The checkbox owns form input; return focus to the canvas before Escape.
  await pointClick({ x: 230, y: 265 }); await key('Escape'); await until(async () => (await state()).selectedIds.length === 0, 'no-selection premise')
  window.setContentSize(580, 800); await flush()
  const { camera } = await state()
  check(await evaluate('innerWidth') < (620 + camera.x) * camera.z, 'One object must be outside the viewport')
  const all = await copy('svg'); check(/width="624"/.test(all.bytes.toString()), 'No selection did not include the offscreen object'); await record('whole-page-offscreen')
  window.setContentSize(1280, 800); await flush()
  for (const format of ['svg', 'png']) for (const fault of ['NotAllowedError', 'Error']) {
    await evaluate(`__COPY_IMAGE_BOUNDARY__.configure({fault:${JSON.stringify(fault)}});true`)
    const before = (await memory()).writes.length
    await click('[data-copy-image=edit]'); await click('[data-copy-image=open]'); await click(`[data-copy-image=copy-as-${format}]`)
    await until(async () => !(await outputState()).busy && (await outputState()).message.startsWith('复制失败'), 'write rejection')
    check((await memory()).writes.length === before + 1 && !(await memory()).writes.at(-1).completed, 'Failed write retried or reported success')
    await record(`${format}-${fault}`)
    if (fault === 'NotAllowedError') await writeFile(join(output, `rejected-${format}.png`), (await wc.capturePage()).toPNG())
    await evaluate('__COPY_IMAGE_BOUNDARY__.configure();true'); await copy(format)
  }
  await writeFile(join(output, 'success.png'), (await wc.capturePage()).toPNG())
  await evaluate('__COPY_IMAGE_BOUNDARY__.configure({hold:true});true')
  const heldBefore = (await memory()).writes.length, completedBefore = (await outputState()).copies.length
  await pointClick({ x: 230, y: 265 }); await key('C', [mod, 'shift'])
  await until(async () => (await memory()).writes.length === heldBefore + 1, 'held write')
  const busy = await outputState(); check(busy.busy && busy.message === '正在复制…' && busy.copies.length === completedBefore, 'Success reported before write fulfilled')
  check(await evaluate('[...document.querySelectorAll("[data-export]:not([data-export=cancel])")].every(b=>b.disabled)'), 'Download did not share the busy gate')
  await key('C', [mod, 'shift']); check((await memory()).writes.length === heldBefore + 1, 'Busy shortcut started another write')
  await click('[data-export=cancel]'); await until(async () => !(await outputState()).busy, 'cancellation')
  check((await outputState()).message.includes('结果未知'), 'Cancellation after write started was labelled known')
  await record('write-cancelled-unknown'); await evaluate('__COPY_IMAGE_BOUNDARY__.release();true'); await flush()
  check((await outputState()).message.includes('结果未知') && (await outputState()).copies.length === completedBefore, 'Late write changed cancellation to success')
  await writeFile(join(output, 'cancelled-unknown.png'), (await wc.capturePage()).toPNG())
  const final = await state(); check(final.revision === initial.revision && final.commitCalls === initial.commitCalls, 'Image copying wrote a document transaction')
  check((await outputState()).history.length === 0, 'Image copying invoked download')
  // Only fixture setup edits the private board. Copying the now unselectable
  // object must neither alter selection nor fall back to the full page.
  await pointClick({ x: 230, y: 265 }); await key('L', ['shift'])
  await until(async () => { const current = await state(); return current.commitCalls === final.commitCalls + 1 && !current.submitting && current.selectedIds.length === 0 }, 'lock fixture')
  const locked = await state(), copiedLock = await copy('svg', true)
  check(/width="204"/.test(copiedLock.bytes.toString()), 'Right-clicking a locked shape copied other shapes')
  const lockedPng = nativeImage.createFromBuffer((await copy('png', true)).bytes)
  check(lockedPng.getSize().width === 408 && lockedPng.getSize().height === 208, 'Right-clicking a locked shape did not constrain PNG')
  // The right press chose the locked shape for the board's menu, as the old app does (#482): copying
  // it commits nothing, and a press on the board shuts the menu and lets it go.
  const afterLock = await state()
  const unchanged = afterLock.commitCalls === locked.commitCalls && afterLock.revision === locked.revision
  check(afterLock.selectedIds.length === 1 && unchanged, 'Locked copy changed selected IDs or committed')
  await pointClick({ x: 1100, y: 150 }); await until(async () => (await state()).selectedIds.length === 0, 'locked choice let go')
  check((await state()).commitCalls === locked.commitCalls, 'Letting the locked choice go committed')
  await record('locked-right-click')
  await window.loadURL(`${url}/?gallery=export&case=empty&edgeScrolling=0`)
  await until(async () => (await state())?.ready, 'empty fixture')
  for (const opener of ['[data-copy-image=edit]', '#canvas']) {
    if (opener === '#canvas') await pointClick({ x: 300, y: 280 }, 'right'); else await click(opener)
    check(await evaluate('document.querySelector("[data-copy-image=open]").disabled && document.activeElement === document.querySelector(".copy-image-menu")'), 'Disabled menu did not retain keyboard focus')
    await key('Escape')
    check(await evaluate(`document.querySelector('.copy-image-menu').hidden && document.activeElement === document.querySelector(${JSON.stringify(opener)})`), 'Escape did not close the disabled menu and restore focus')
  }
  await key('C', [mod, 'shift']); await flush()
  check((await memory()).writes.length === 0, 'Empty page shortcut wrote an image'); await record('empty-page')
  check(!prepared.pending.size && prepared.frames.every(row => row.ready && row.resumed), 'Child guards were not acknowledged')
  return { stages: stages.length, proof: prepared.proof, frames: prepared.frames, native: prepared.blocked, manual: ['OS permission', 'cross-app SVG/PNG paste', 'real IME', 'final appearance'] }
}
