// The export check's page in WebKit (#622, #719), run by export-check.mjs in a Node process of its own,
// one process a mode. The page may only download: every clipboard, print, dialog, window and unknown
// request is a violation and ends the run. The guard is a script of the page's context, which runs in
// every frame of every origin before the frame's own scripts. There is no main process whose
// clipboard, print or dialog would need locking, as Electron's had (their red proofs left with it);
// what this process could reach outside itself is the network, which is locked and proved.
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { resolve, join, relative, isAbsolute, dirname, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import tls from 'node:tls'
import { setTimeout as delay } from 'node:timers/promises'
import { launchWebKit, newWebKitPage } from '../webkit-page.mjs'
import { lockFunctions } from './copy-image-smoke.mjs'

let browser = null, ending = false, report = () => {}
// The browser is closed on the way out, so that what it loaded is recorded (webkit-page.mjs).
function end(code) {
  setTimeout(() => process.exit(code), 5000)
  void Promise.resolve(browser?.close()).finally(() => process.exit(code))
}
function stop(error) {
  if (ending) return
  ending = true
  try { report({ ok: false, error: String(error?.stack || error) }) } catch {}
  end(1)
}
process.on('uncaughtException', stop); process.on('unhandledRejection', stop)
const manifest = JSON.parse(readFileSync(process.argv.at(-1), 'utf8'))
const root = realpathSync(resolve(dirname(fileURLToPath(import.meta.url)), '../..'))
const scratch = join(root, '.scratch')
// Asked of the preview alone, for it reads no board (#918); the wait around it watches the guards meanwhile.
const isDrawn = '(()=>{const s=window.__HICANVAS_RENDERER_PREVIEW__?.readiness();if(s?.error)throw Error(s.error);return s?.ready})()'
function inside(base, value) {
  const full = resolve(value), part = relative(base, full)
  if (!part || part === '..' || part.startsWith('..' + sep) || isAbsolute(part)) throw new Error('EXPORT_DENIED:download-path')
  for (let p = full; p !== base; p = dirname(p)) if (existsSync(p) && (lstatSync(p).isSymbolicLink() || realpathSync(p) !== p)) throw new Error('EXPORT_DENIED:download-symlink')
  return full
}
inside(scratch, manifest.output); inside(manifest.output, manifest.result)
const evidence = { mode: manifest.mode, pid: process.pid, fingerprint: manifest.fingerprint, runtime: process.versions, violations: [], frames: [], downloads: [], samples: [], errors: [], network: [] }
report = extra => writeFileSync(manifest.result, JSON.stringify({ ...evidence, ...extra }, null, 2))
const denied = name => { evidence.violations.push(name); const error = new Error(`EXPORT_DENIED:${name}`); stop(error); throw error }

// Serialized into each frame before authored scripts. No original clipboard
// getter is evaluated. A owns downloads only; every clipboard/print call is red.
function pageGuard() {
  if (globalThis.__HICANVAS_EXPORT_GUARD__) return
  const binding = globalThis.__exportBoundary
  if (typeof binding !== 'function') throw new Error('Missing guard binding')
  const blocked = name => { binding(JSON.stringify({ denied: name })); throw new Error(`EXPORT_DENIED:${name}`) }
  const set = (object, name, value) => Object.defineProperty(object, name, { value, configurable: false, writable: false })
  const memory = Object.freeze(Object.fromEntries(['read', 'readText', 'write', 'writeText'].map(name => [name, () => blocked(`browser.clipboard.${name}`)])))
  Object.defineProperty(Navigator.prototype, 'clipboard', { get: () => memory, configurable: false })
  set(navigator, 'clipboard', memory)
  const original = Document.prototype.execCommand
  set(Document.prototype, 'execCommand', function (name, ...args) { return /^(copy|cut|paste)$/i.test(name) ? blocked(`execCommand.${name}`) : original.call(this, name, ...args) })
  for (const type of ['copy', 'cut', 'paste']) document.addEventListener(type, event => { if (event.isTrusted) { event.preventDefault(); event.stopImmediatePropagation(); blocked(`trusted.${type}`) } }, true)
  for (const name of ['print', 'alert', 'confirm', 'prompt', 'open', 'showOpenFilePicker', 'showSaveFilePicker', 'showDirectoryPicker']) {
    const fn = () => blocked(`window.${name}`)
    if (typeof Window.prototype[name] === 'function') set(Window.prototype, name, fn)
    if (typeof window[name] === 'function') set(window, name, fn)
  }
  if (typeof HTMLInputElement.prototype.showPicker === 'function') set(HTMLInputElement.prototype, 'showPicker', () => blocked('file-picker'))
  document.addEventListener('click', event => { if (event.target?.closest?.('input[type=file]')) { event.preventDefault(); event.stopImmediatePropagation(); blocked('file-picker') } }, true)
  set(window, '__HICANVAS_EXPORT_GUARD__', Object.freeze({
    intact: () => navigator.clipboard === memory,
    probe(name) {
      if (name === 'clipboard') return navigator.clipboard.readText()
      if (name === 'print') return window.print()
      if (name === 'dialog') return window.alert('synthetic')
      if (name === 'network') return fetch('https://export-denied.example.invalid/probe')
      if (name === 'download') {
        const a = document.createElement('a'); a.href = 'data:application/octet-stream;base64,c3ludGhldGlj'; a.download = 'synthetic.bin'; document.body.append(a); a.click(); a.remove(); return true
      }
      throw new Error('Unknown probe')
    },
  }))
}

async function run() {
  const origin = new URL(manifest.url).origin, port = new URL(origin).port, ports = new Set([port])
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin) || port === '43398') throw new Error('Unknown synthetic host')
  const downloads = inside(manifest.output, join(manifest.output, `downloads-${manifest.mode}`)); mkdirSync(downloads, { recursive: true })
  browser = await launchWebKit()
  lockFunctions(globalThis, 'node', denied, ['fetch'])
  lockFunctions(http, 'node.http', denied, ['request', 'get'])
  lockFunctions(https, 'node.https', denied, ['request', 'get'])
  lockFunctions(net, 'node.net', denied, ['connect', 'createConnection'])
  lockFunctions(net.Socket.prototype, 'node.socket', denied, ['connect'])
  lockFunctions(tls, 'node.tls', denied, ['connect'])
  if (manifest.mode === 'native-network') { globalThis.fetch('https://example.invalid'); throw new Error('Native red did not stop') }
  const opened = await newWebKitPage(browser, { width: 1280, height: 800 }), wc = opened.page, page = opened.playwright
  wc.setWindowOpenHandler(() => { denied('window-open'); return { action: 'deny' } })
  wc.on('render-process-gone', (_event, detail) => stop(new Error(`Renderer ${detail.reason}`)))
  wc.on('console-message', details => { if (details.level === 'error') evidence.errors.push(details.message) })
  page.on('dialog', dialog => denied(`dialog ${dialog.type()}`))

  let networkCase = 'guard', networkPhase = 'guard', displayedTargets = new Set()
  const networkTarget = 'https://export-observation.example.invalid/content.png'
  // What /__export_resource answers (service.mjs): fixed synthetic pixels.
  const networkPixels = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><path fill="rgb(32,239,96)" d="M0 0H20V20H0Z"/></svg>'
  const contentName = /^[a-f0-9]{48}\.localhost$/
  const local = host => ['localhost', '127.0.0.1'].includes(host) || contentName.test(host)
  const owned = url => ['http:', 'ws:'].includes(url.protocol) && ports.has(url.port) && local(url.hostname)
  const external = value => { try { const url = new URL(value); return !['data:', 'blob:', 'about:'].includes(url.protocol) && !owned(url) } catch { return true } }
  function requestSource(request) {
    const frames = []
    try {
      for (let frame = request.frame(); frame && frames.length < 16; frame = frame.parentFrame()) {
        frames.push(frame.url())
        // A neutral about:blank capture frame inherits its content parent's
        // source. Determine provenance from frame metadata, never destination.
        if (/^(about:blank|about:srcdoc)?$/.test(frame.url())) continue
        const url = new URL(frame.url())
        if (url.origin === origin) return { source: 'board', frames }
        if (owned(url) && contentName.test(url.hostname)) return { source: 'content', frames }
        return { source: 'unknown', frames }
      }
    } catch {}
    // Missing frame metadata cannot turn a request into a trusted content one.
    return { source: 'unknown', frames }
  }
  await opened.context.route(() => true, route => {
    const request = route.request()
    let allowed = false
    try {
      const url = new URL(request.url())
      allowed = ['data:', 'blob:', 'about:'].includes(url.protocol) || owned(url)
      if (url.origin === origin && url.pathname.startsWith('/api/') && !['/api/health', '/api/content-host/instances'].includes(url.pathname)) {
        allowed = false
      }
    } catch {}
    const row = {
      url: request.url(), ...requestSource(request), referrer: request.headers().referer ?? '', type: request.resourceType(),
      case: networkCase, phase: networkPhase, external: external(request.url()), allowed,
    }
    // Test-only substitution: observe the intended remote destination and
    // answer with fixed pixels before DNS/TCP (Playwright cannot redirect, as
    // Electron did). This is not a product networking policy or proof that
    // generated content works fully offline.
    const declared = manifest.mode === 'smoke' && networkCase === 'network' && row.source === 'content'
      && request.method() === 'GET' && row.type === 'image' && row.url === networkTarget
    if (declared && (networkPhase === 'display' || networkPhase === 'export' && displayedTargets.has(row.url))) {
      row.allowed = true; row.redirected = true; evidence.network.push(row)
      const headers = { 'cache-control': 'no-store', 'access-control-allow-origin': '*' }
      return route.fulfill({ status: 200, contentType: 'image/svg+xml', headers, body: networkPixels })
    }
    evidence.network.push(row)
    if (allowed) return route.continue()
    void route.abort().catch(() => {})
    denied('network')
  })
  const saving = []
  async function save(download) {
    let path
    const name = `${evidence.downloads.length}-${download.suggestedFilename().replace(/[^a-zA-Z0-9._-]/g, '_')}`
    try { path = inside(downloads, join(downloads, manifest.mode.endsWith('-download') ? '../refused.bin' : name)) }
    catch { await download.cancel().catch(() => {}); denied('download-path') }
    const row = { path, state: 'started' }; evidence.downloads.push(row)
    // WebKit holds the bytes from the click on: the app's revoking the address right after does not reach them.
    try { await download.saveAs(path); row.state = 'completed' } catch { row.state = 'failed' }
    row.bytes = existsSync(path) ? statSync(path).size : 0
  }
  page.on('download', download => saving.push(save(download)))

  // A frame's guard is in before its scripts run; each child frame that loaded a page has said so.
  const guarded = new Set()
  await opened.context.exposeBinding('__exportBoundary', ({ frame }, payload) => {
    const value = JSON.parse(payload)
    if (!value.ready) denied(value.denied || 'guard-binding')
    else if (frame !== page.mainFrame()) { guarded.add(frame); evidence.frames.push({ url: value.url }) }
  })
  await opened.context.addInitScript(`try{(${pageGuard.toString()})();__exportBoundary(JSON.stringify({ready:true,url:location.href}));}`
    + `catch(error){__exportBoundary(JSON.stringify({denied:'guard-install',error:String(error)}));window.stop();throw error;}`)
  const unguarded = () => page.frames().filter(frame => frame !== page.mainFrame() && /^https?:/.test(frame.url()) && !guarded.has(frame))
  async function guards() {
    const end = Date.now() + 3500
    while (unguarded().length) { if (Date.now() > end) throw new Error(`Child guard not ready: ${unguarded().map(frame => frame.url())}`); await delay(10) }
    if (evidence.violations.length) throw new Error('Export guard audit failed')
  }
  const evaluate = code => wc.executeJavaScript(code)
  async function until(code, timeout = 30000) {
    const end = Date.now() + timeout
    while (Date.now() < end) { await guards(); const value = await evaluate(code); if (value) return value; await delay(25) }
    throw new Error(`Wait timed out: ${code}`)
  }
  await wc.loadURL(`${manifest.url}/__export_guard`)
  if (!await evaluate('window.__HICANVAS_EXPORT_GUARD__.intact()')) throw new Error('Main guard missing')
  // A probe's refusal reaches this process through the binding, which ends it: the page only keeps its own throw.
  if (manifest.mode.startsWith('page-')) {
    const probe = `window.__HICANVAS_EXPORT_GUARD__.probe(${JSON.stringify(manifest.mode.slice(5))})`
    await evaluate(`(()=>{try{${probe}}catch(error){if(!String(error).includes('EXPORT_DENIED:'))throw error}return true})()`)
  }
  if (manifest.mode.startsWith('frame-')) {
    const source = JSON.stringify(manifest.url.replace('127.0.0.1', 'localhost') + '/__export_guard?probe=' + manifest.mode.slice(6))
    await evaluate(`(()=>{const frame=document.createElement('iframe');frame.src=${source};document.body.append(frame);return true})()`)
  }
  if (manifest.mode.startsWith('page-') || manifest.mode.startsWith('frame-')) { await delay(3000); throw new Error('Browser/frame red did not stop') }
  if (manifest.mode === 'green') {
    await evaluate("window.__HICANVAS_EXPORT_GUARD__.probe('download')")
    await until('true'); while (!evidence.downloads.some(row => row.state === 'completed')) await delay(25)
    if (!evidence.downloads.some(row => row.bytes === 9)) throw new Error('Synthetic download failed')
  } else if (manifest.mode === 'smoke') {
    const health = await evaluate("fetch('/api/health').then(r=>r.json())")
    if (!Number.isInteger(health.contentHost?.port) || health.contentHost.port === 43398) throw new Error('Unknown content host')
    ports.add(String(health.contentHost.port))
    for (const kind of manifest.cases.filter(name => name !== 'static-2x')) {
      networkCase = kind; networkPhase = 'display'; displayedTargets = new Set()
      await wc.loadURL(`${manifest.url}/?gallery=export&case=${kind}&edgeScrolling=0&reduceMotion=1`)
      await until(isDrawn)
      await until('window.__HICANVAS_EXPORT_PROBE__.mediaReady()')
      await guards()
      if (kind === 'network') {
        const end = Date.now() + 10000
        while (!evidence.network.some(row => row.case === kind && row.phase === 'display' && row.source === 'content' && row.url === networkTarget)) {
          if (Date.now() > end) throw new Error('Content display network sample missing')
          await delay(25)
        }
      }
      displayedTargets = new Set(evidence.network.filter(row => row.case === kind && row.phase === 'display' && row.source === 'content' && row.external).map(row => row.url))
      networkPhase = 'export'
      evidence.samples.push({ kind, result: await evaluate(`window.__HICANVAS_EXPORT_PROBE__.verify(${JSON.stringify(kind)})`) })
      if (kind === 'external') {
        const requests = evidence.network.filter(row => row.case === kind && row.external)
        if (requests.length) throw new Error(`External board assets made requests: ${JSON.stringify(requests)}`)
        evidence.samples.push({ case: 'external-network', externalRequests: requests.length })
      }
      if (kind === 'static') {
        for (const type of ['mouseDown', 'mouseUp']) wc.sendInputEvent({ type, x: 300, y: 280, button: 'left', clickCount: 1 })
        await until('window.__HICANVAS_RENDERER_PREVIEW__.getState().selectedIds.length===1')
        for (const name of ['selection-svg', 'selection-png', 'all-svg', 'background', 'selection-png']) {
          await guards()
          const before = await evaluate('window.__HICANVAS_EXPORT_PROBE__.inspect()')
          const box = await evaluate(`(()=>{const r=document.querySelector('[data-export="${name}"]').getBoundingClientRect()
            return{x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`)
          for (const type of ['mouseMove', 'mouseDown', 'mouseUp']) wc.sendInputEvent({ type, ...box, button: 'left', clickCount: 1 })
          // A queued native click has not necessarily entered the handler when
          // busy is still false. Wait for this action's observable completion.
          const probe = 'const s=window.__HICANVAS_EXPORT_PROBE__.inspect();'
          await until(name === 'background'
            ? `(()=>{${probe}return !s.busy&&s.background===${!before.background}})()`
            : `(()=>{${probe}if(s.lastError)throw Error(s.lastError.message||s.lastError);return !s.busy&&s.history.length===${before.history.length + 1}})()`)
          evidence.samples.push({ nativeAction: name, result: await evaluate('window.__HICANVAS_EXPORT_PROBE__.inspect()') })
        }
        await until('window.__HICANVAS_EXPORT_PROBE__.inspect().history.length===4')
        await delay(100)
        const native = await evaluate('window.__HICANVAS_EXPORT_PROBE__.inspect()')
        evidence.samples.push({ native })
        // What was saved is what the app handed over, though it revoked each address at once.
        await Promise.all(saving)
        const saved = evidence.downloads.map(row => row.bytes), handed = native.history.map(row => row.bytes)
        const lost = JSON.stringify({ saved, handed })
        if (JSON.stringify(saved) !== JSON.stringify(handed)) throw new Error(`Downloaded files differ from what was handed over: ${lost}`)
      }
      const screenshot = await wc.capturePage(); writeFileSync(join(manifest.output, `${kind}.png`), screenshot.toPNG())
      const exported = evidence.network.filter(row => row.case === kind && row.phase === 'export' && row.external)
      if (exported.some(row => row.source !== 'content' || !displayedTargets.has(row.url))) throw new Error(`Export added a network target: ${JSON.stringify(exported)}`)
      if (kind === 'network' && !exported.length) throw new Error('Content export network positive sample missing')
      const counted = source => exported.filter(row => row.source === source).length
      evidence.samples.push({
        case: `${kind}-network`, boardExternalRequests: counted('board'), unknownExternalRequests: counted('unknown'),
        contentDisplayTargets: [...displayedTargets], contentExportRequests: exported,
        unredirectedExternalRequests: exported.filter(row => !row.redirected).length,
      })
    }
    if (manifest.cases.includes('static-2x')) {
      await wc.debugger.sendCommand('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 2, mobile: false })
      await wc.loadURL(`${manifest.url}/?gallery=export&case=static&edgeScrolling=0&reduceMotion=1`)
      await until(isDrawn)
      evidence.samples.push({ dpr: 2, result: await evaluate("window.__HICANVAS_EXPORT_PROBE__.verify('static')") })
    }
    await Promise.all(saving)
    // The four files the buttons of the first board save.
    const files = manifest.cases.includes('static') ? 4 : 0
    if (evidence.downloads.length !== files || evidence.downloads.some(row => row.state !== 'completed')) throw new Error('Native download result incomplete')
  } else throw new Error('Unknown explicit export mode')
  await guards()
  if (evidence.errors.length) throw new Error(`Uncaught browser errors: ${JSON.stringify(evidence.errors)}`)
  if (ending) return
  report({ ok: true }); ending = true; end(0)
}
const deadline = setTimeout(() => stop(new Error('Export native check timed out')), 150000)
run().catch(stop).finally(() => clearTimeout(deadline))
