// The flatten check's page in WebKit (#622, #719): a suite of native-suites.mjs, run by
// webkit-suite.mjs in a Node process of its own. There is no main process whose clipboard, dialog or
// print would need locking, as Electron's had (their three red proofs left with it): what this
// process could reach outside itself is the network and files, locked and proved below.
import { writeFile } from 'node:fs/promises'
import { existsSync, lstatSync, realpathSync } from 'node:fs'
import { resolve, relative, isAbsolute, join, dirname, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import tls from 'node:tls'
import { setTimeout as delay } from 'node:timers/promises'
import { pngPixels } from '../png-pixels.mjs'
import { lockFunctions } from './copy-image-smoke.mjs'

const check = (value, message) => { if (!value) throw new Error(message) }
async function until(predicate, label, duration = 30000) {
  const end = Date.now() + duration
  while (Date.now() < end) { const value = await predicate(); if (value) return value; await delay(25) }
  throw new Error(`扁平化检查等待超时：${label}`)
}
function pageGuard(origin, contentPort) {
  if (globalThis.__HICANVAS_FLATTEN_GUARD__) return
  const emit = globalThis.__flattenBoundary
  const denied = name => { emit(JSON.stringify({ denied: name })); throw new Error(`FLATTEN_DENIED:${name}`) }
  const lock = (object, name, value) => Object.defineProperty(object, name, { value, writable: false, configurable: false })
  const memory = Object.freeze(Object.fromEntries(['read', 'readText', 'write', 'writeText'].map(name => [name, () => denied('clipboard')])))
  Object.defineProperty(Navigator.prototype, 'clipboard', { get: () => memory, configurable: false }); lock(navigator, 'clipboard', memory)
  const exec = Document.prototype.execCommand
  lock(Document.prototype, 'execCommand', function(name, ...args) { return /^(copy|cut|paste)$/i.test(name) ? denied('clipboard') : exec.call(this, name, ...args) })
  for (const name of ['copy', 'cut', 'paste']) document.addEventListener(name, event => { if (event.isTrusted) { event.preventDefault(); event.stopImmediatePropagation(); denied('clipboard') } }, true)
  for (const name of ['print', 'alert', 'confirm', 'prompt', 'open', 'showOpenFilePicker', 'showSaveFilePicker', 'showDirectoryPicker']) if (typeof window[name] === 'function') lock(window, name, () => denied(name === 'print' ? 'print' : 'dialog'))
  if (typeof HTMLInputElement.prototype.showPicker === 'function') lock(HTMLInputElement.prototype, 'showPicker', () => denied('dialog'))
  document.addEventListener('click', event => { if (event.target?.closest?.('input[type=file]')) { event.preventDefault(); event.stopImmediatePropagation(); denied('dialog') } }, true)
  const originalFetch = globalThis.fetch
  lock(globalThis, 'fetch', function(input, options) {
    const url = new URL(typeof input === 'string' ? input : input.url || String(input), location.href)
    const local = url.origin === origin || url.hostname === 'localhost' && url.port === new URL(origin).port || contentPort && /^[a-f0-9]{48}\.localhost$/.test(url.hostname) && Number(url.port) === contentPort
    if (!['data:', 'blob:'].includes(url.protocol) && (!local || /^\/api\/(?:image-models|settings|model)/.test(url.pathname))) return denied('network')
    return originalFetch.call(this, input, options)
  })
  lock(globalThis, '__HICANVAS_FLATTEN_GUARD__', Object.freeze({ intact: () => navigator.clipboard === memory,
    probe(name) {
      if (name === 'clipboard') return navigator.clipboard.readText()
      if (name === 'print') return window.print()
      if (name === 'dialog') return window.alert('synthetic')
      if (name === 'network') return fetch('https://flatten-denied.example.invalid/probe')
      if (name === 'model') return fetch('/api/image-models/generate', { method: 'POST' })
      if (name === 'download') { const a = document.createElement('a'); a.href = 'data:application/octet-stream;base64,c3ludGhldGlj'; a.download = 'refused.bin'; document.body.append(a); a.click(); a.remove(); return true }
      throw new Error('未知守卫探针。')
    },
  }))
  emit(JSON.stringify({ ready: true, url: location.href }))
}

// All probes are synthetic. Red attempts are caught and recorded BEFORE the
// editor is loaded; the deny functions stay installed throughout the real run.
export async function prepareFlattenProbe({ createWindow, manifest, errors }) {
  const root = fileURLToPath(new URL('../../', import.meta.url)), origin = new URL(manifest.url).origin
  const blocked = [], network = [], frames = [], proof = [], guarded = new Set()
  const denied = name => { blocked.push(name); return new Error(`FLATTEN_DENIED:${name}`) }
  const inside = (base, path) => {
    const full = resolve(path), part = relative(base, full)
    if (!part || part === '..' || part.startsWith('..' + sep) || isAbsolute(part)) throw denied('file-path')
    for (let current = full; current !== base; current = dirname(current)) {
      if (existsSync(current) && (lstatSync(current).isSymbolicLink() || realpathSync(current) !== current)) throw denied('file-path')
    }
    return full
  }
  check(/^http:\/\/127\.0\.0\.1:\d+$/.test(origin) && new URL(origin).port !== '43398', '仅允许隔离本机服务。')
  inside(join(root, '.scratch'), manifest.output); inside(manifest.output, manifest.result)
  const window = await createWindow('flatten'), wc = window.webContents, page = window.playwright, evaluate = code => wc.executeJavaScript(code)
  const refuse = name => { throw denied(name) }
  const offline = () => refuse('network')
  lockFunctions(globalThis, 'node', offline, ['fetch'])
  lockFunctions(http, 'http', offline, ['request', 'get'])
  lockFunctions(https, 'https', offline, ['request', 'get'])
  lockFunctions(net, 'net', offline, ['connect', 'createConnection'])
  lockFunctions(net.Socket.prototype, 'socket', offline, ['connect'])
  lockFunctions(tls, 'tls', offline, ['connect'])
  wc.setWindowOpenHandler(() => { denied('dialog'); return { action: 'deny' } })
  page.on('dialog', dialog => { denied('dialog'); dialog.dismiss().catch(() => {}) })
  page.on('download', download => { denied('download'); download.cancel().catch(() => {}) })
  // Over the window's own (later routes come first): this page may also reach localhost.
  await window.context.route(() => true, route => {
    const request = route.request()
    let allowed = false
    try {
      const url = new URL(request.url())
      const hosted = /^[a-f0-9]{48}\.localhost$/.test(url.hostname)
      const content = manifest.contentPort && url.protocol === 'http:' && Number(url.port) === manifest.contentPort && hosted
      const own = ['http:', 'ws:'].includes(url.protocol) && ['127.0.0.1', 'localhost'].includes(url.hostname) && url.port === new URL(origin).port
      allowed = ['data:', 'blob:'].includes(url.protocol) || content || own
      if (/^\/api\/(?:image-models|settings|model)/.test(url.pathname)) allowed = false
    } catch { /* invalid protocols remain refused */ }
    network.push({ url: request.url(), type: request.resourceType(), allowed })
    if (allowed) return route.continue()
    denied('network')
    return route.abort()
  })
  // A frame's guard is in before its scripts run; each child frame that loaded a page has said so.
  await window.context.exposeBinding('__flattenBoundary', ({ frame }, payload) => {
    const value = JSON.parse(payload)
    if (!value.ready) denied(value.denied)
    else if (frame !== page.mainFrame()) { guarded.add(frame); frames.push({ url: value.url }) }
  })
  console.log('FLATTEN_STAGE install-guards')
  await window.context.addInitScript(`(${pageGuard.toString()})(${JSON.stringify(origin)},${JSON.stringify(manifest.contentPort || 0)})`)
  await window.loadURL(`${origin}/__export_guard`)
  const red = async (name, operation) => {
    const start = blocked.length
    try { await operation() } catch { /* the expected denial is asserted below */ }
    await until(() => blocked.length > start, `红探针 ${name}`, 5000)
    await delay(50)
    check(blocked.slice(start).every(item => item === name), `红探针未拒绝：${name}`)
    proof.push({ name, denied: blocked.splice(start) })
  }
  // A probe's refusal stays in the page as a throw: a rejected script would end the page's queue.
  const probeScript = name => `(()=>{try{window.__HICANVAS_FLATTEN_GUARD__.probe(${JSON.stringify(name)})}`
    + `catch(error){if(!String(error).includes('FLATTEN_DENIED:'))throw error}return true})()`
  await red('network', () => globalThis.fetch('https://flatten-denied.example.invalid/probe'))
  await red('file-path', () => inside(manifest.output, join(manifest.output, '../refused.bin')))
  const probes = ['clipboard', 'dialog', 'print', 'network', 'model', 'download']
  for (const name of probes) await red(name === 'model' ? 'network' : name, () => evaluate(probeScript(name)))
  const framed = JSON.stringify(origin.replace('127.0.0.1', 'localhost') + '/__export_guard')
  await evaluate(`(()=>{const frame=document.createElement('iframe');frame.src=${framed};document.body.append(frame)})()`)
  await until(() => guarded.size, '跨源子框保护')
  const child = page.frames().find(frame => frame.url().includes('localhost'))
  check(child && guarded.has(child), '跨源子框没有装上保护')
  for (const name of probes) await red(name === 'model' ? 'network' : name, () => child.evaluate(probeScript(name)))
  check(await evaluate('window.__HICANVAS_FLATTEN_GUARD__.intact()'), '绿探针没有完整保护')
  check(blocked.length === 0, '红探针残留未归档违规')
  // Expected red exceptions can reach the console; keep the exact red messages
  // as proof, then collect the application stage independently.
  const redErrors = errors.splice(0)
  console.log('FLATTEN_STAGE guards-passed')
  const unguarded = () => page.frames().filter(frame => frame !== page.mainFrame() && /^https?:/.test(frame.url()) && !guarded.has(frame))
  const assertGuards = () => until(() => !unguarded().length, '子框保护确认', 3500)
  const save = (name, bytes) => writeFile(inside(manifest.output, join(manifest.output, name)), bytes)
  return { window, prepared: { blocked, network, frames, proof, redErrors, save, assertGuards } }
}

// Each stage from a board of its own (#883).
export async function flattenSmoke(window, output, probe, stage) {
  const wc = window.webContents, evaluate = code => wc.executeJavaScript(code), mod = process.platform === 'darwin' ? 'meta' : 'control'
  const read = () => evaluate('window.__HICANVAS_FLATTEN_PROBE__.read()'), samples = [], origin = new URL(wc.getURL()).origin
  const flush = () => evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))')
  const key = async (keyCode, modifiers = []) => { for (const type of ['keyDown', 'keyUp']) { wc.sendInputEvent({ type, keyCode, modifiers }); await flush() } }
  const click = async (x, y, modifiers = []) => { for (const type of ['mouseDown', 'mouseUp']) { wc.sendInputEvent({ type, x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1, modifiers }); await flush() } }
  const button = async selector => {
    const p = await evaluate(`(()=>{const n=document.querySelector(${JSON.stringify(selector)}),r=n?.getBoundingClientRect();if(!r||n.disabled||document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)!==n)throw Error('按钮不可命中');return{x:r.x+r.width/2,y:r.y+r.height/2}})()`)
    await click(p.x, p.y)
  }
  const snapshot = value => JSON.stringify(Object.fromEntries(Object.entries(value.document.store).filter(([, r]) => r.typeName !== 'asset')), (_key, item) => item && typeof item === 'object' && !Array.isArray(item) ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item)
  const capture = () => evaluate('window.__HICANVAS_FLATTEN_PROBE__.capture()')
  async function load(kind) {
    await window.loadURL(`${origin}/?gallery=flatten&case=${kind}&edgeScrolling=0&reduceMotion=1`)
    await until(async () => { const state = await evaluate('window.__HICANVAS_RENDERER_PREVIEW__?.getState()'); if (state?.error) throw new Error(state.error); return state?.ready }, '预览')
    await until(() => evaluate('window.__HICANVAS_FLATTEN_PROBE__.mediaReady()'), '媒体通道')
    await evaluate("document.querySelector('#canvas').focus();void 0")
    check(await evaluate('window.__HICANVAS_FLATTEN_GUARD__.intact()'), '主框保护失效')
    return read()
  }
  // #236: image counts are worked out from the fixture coordinates here, not
  // taken from the plan under test. static/text each have two groups > 128 apart.
  const counts = { static: 2, text: 2, media: 1, 'group-all': 1, 'group-sibling': 1, frame: 1, 'cross-frame': 2, 'frame-root': 2, 'selected-interleave': 2 }
  const others = { 'group-sibling': 2, 'cross-frame': 2, 'frame-root': 1 }
  for (const kind of Object.keys(counts)) {
    if (!stage(kind)) continue
    const before = await load(kind), original = await capture()
    if (['cross-frame', 'frame-root'].includes(kind)) {
      const [first, second] = kind === 'cross-frame' ? [[200, 260], [700, 260]] : [[200, 260], [760, 250]]
      await click(...first); await click(...second, ['shift'])
      check(JSON.stringify([...(await read()).state.selectedIds].sort()) === JSON.stringify(['shape:flat-a', 'shape:flat-b']), `跨父选区准备错误：${kind}`)
    } else await key('a', [mod])
    if (kind === 'group-sibling') {
      await key('Enter')
      const group = before.document.store['shape:flat-group'], sibling = before.document.store['shape:flat-sibling']
      const x = sibling.x + sibling.props.w / 2, y = sibling.y + sibling.props.h / 2
      await click(group.x + x * Math.cos(group.rotation) - y * Math.sin(group.rotation), group.y + x * Math.sin(group.rotation) + y * Math.cos(group.rotation), ['shift'])
      check(JSON.stringify([...(await read()).state.selectedIds].sort()) === JSON.stringify(['shape:flat-a', 'shape:flat-b']), '未选兄弟准备选区错误')
    }
    check((await read()).availability.status === 'ready', `成功格选区不可扁平化：${kind}`)
    if (kind === 'static') await button('[data-flatten-action=start]')
    else await key('f', ['shift'])
    console.log('FLATTEN_ACTION ' + JSON.stringify(await evaluate(`(()=>{const p=window.__HICANVAS_FLATTEN_PROBE__.read(),s=window.__HICANVAS_RENDERER_PREVIEW__.getState();return{selected:p.state.selectedIds,phase:p.state.flattenStatus,tool:p.state.toolId,mode:p.state.mode,input:p.state.inputContext,availability:p.availability,commits:p.commits,error:s.lastError,notice:s.lastNotice}})()`)))
    const after = await until(async () => { const value = await read(); if (value.state.lastError) throw new Error(value.state.lastError.message); return !value.submitting && value.state.flattenStatus?.phase === 'idle' && value.commits === before.commits + 1 && value }, `替换${kind}`)
    const shapes = Object.values(after.document.store).filter(r => r.typeName === 'shape')
    const images = shapes.filter(shape => shape.type === 'image' && !before.document.store[shape.id])
    check(images.length === counts[kind] && JSON.stringify([...after.state.selectedIds].sort()) === JSON.stringify(images.map(shape => shape.id).sort()) && shapes.length === images.length + (others[kind] || 0), `图片张数或选区不符：${kind} ${images.length}`)
    if (kind === 'cross-frame') check(JSON.stringify(images.map(shape => shape.parentId).sort()) === JSON.stringify(['shape:flat-frame', 'shape:flat-frame2']), '跨框没有各回原框')
    if (kind === 'frame-root') check(images.map(shape => shape.parentId === 'shape:flat-frame').sort().join() === 'false,true', '框内和根级没有各回原父级')
    for (const id of { 'group-sibling': ['shape:flat-group', 'shape:flat-sibling'], 'cross-frame': ['shape:flat-frame', 'shape:flat-frame2'], 'frame-root': ['shape:flat-frame'] }[kind] || []) check(JSON.stringify(after.document.store[id]) === JSON.stringify(before.document.store[id]), '组或未选兄弟被改变')
    const final = await capture(), left = pngPixels(Buffer.from(original.base64, 'base64')), right = pngPixels(Buffer.from(final.base64, 'base64'))
    check(left.width === right.width && left.height === right.height, '像素画布尺寸变化')
    const a = left.data, b = right.data; let changed = 0, ink = 0, delta = 0
    for (let i = 0; i < a.length; i += 4) { if (a[i + 3]) ink++; const d = Math.max(...[0, 1, 2, 3].map(k => Math.abs(a[i + k] - b[i + k]))); if (d) changed++; delta += d }
    check(ink > 1000, '源画面为空，不能算像素通过')
    // Raster resampling may change antialiasing at the same geometry. Keep
    // the full counts/artifacts and require most visible source pixels agree.
    check(delta / (ink * 255) < .025, `画面变化过大：${kind}/${changed}/${ink}`)
    await probe.save(`${kind}-before.png`, Buffer.from(original.base64, 'base64')); await probe.save(`${kind}-after.png`, Buffer.from(final.base64, 'base64'))
    await key('z', [mod]); await until(async () => snapshot(await read()) === snapshot(before), '一次撤销')
    // Restoring media records mounts new frames asynchronously. Do not redo
    // while those paused targets are still installing their guards/channels.
    await until(() => evaluate('window.__HICANVAS_FLATTEN_PROBE__.mediaReady()'), '撤销后媒体通道')
    await probe.assertGuards()
    await key('z', [mod, 'shift']); await until(async () => snapshot(await read()) === snapshot(after), '一次重做')
    samples.push({ kind, oneCommit: true, oneUndoRedo: true, changedPixels: changed, sourceInk: ink, normalizedDelta: delta / (ink * 255), images, original: { ...original, base64: undefined }, final: { ...final, base64: undefined } })
    await probe.save('flatten-progress.json', JSON.stringify({ samples, proof: probe.proof, frames: probe.frames }, null, 2))
    await probe.assertGuards()
  }
  if (stage('孤立图片')) {
    const single = await load('image')
    await key('a', [mod])
    await key('f', ['shift'])
    await delay(100)
    check((await read()).commits === single.commits && snapshot(await read()) === snapshot(single), '孤立图片发生替换')
  }
  if (stage('夹着没选的')) {
    const unsupported = await load('interleaved')
    await click(210, 280)
    await click(440, 300, ['shift'])
    const unavailable = await read()
    check(
      unavailable.state.selectedIds.length === 2 && unavailable.availability.status === 'unavailable' && unavailable.availability.message?.includes('夹有未选对象'),
      '夹层拒绝格缺少真实前置',
    )
    await key('f', ['shift'])
    await delay(100)
    check((await read()).commits === unsupported.commits && snapshot(await read()) === snapshot(unsupported), '夹层选择产生了部分替换')
  }
  await probe.save('flatten-native.json', JSON.stringify({ proof: probe.proof, redErrors: probe.redErrors, samples, network: probe.network, frames: probe.frames }, null, 2))
  return { samples, proof: probe.proof, network: probe.network, frames: probe.frames }
}
