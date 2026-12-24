import { createHash } from 'node:crypto'
import net from 'node:net'

export const GIST_FIXTURE_IDS = Object.freeze(['0123456789abcdef0123456789abcdef', 'fedcba9876543210fedcba9876543210', 'abc012'])
const cssUrl = 'https://github.githubassets.com/assets/hicanvas-gist-fixture.css'
// Runs as the locally fulfilled official script, not via debugger evaluation.
// Every attack is finite and targets only this run's synthetic parent/instances.
function fixtureScript(id, css, otherId, broken) {
  const probe = window.__gistFixture = { id, origin: location.origin, attempts: [], violations: [], executions: [], messages: [], inputs: [], css: false }
  for (const type of ['pointerdown', 'input', 'keydown', 'keyup']) addEventListener(type, event => probe.inputs.push({ type, target: event.target?.tagName, trusted: event.isTrusted, key: event.key }))
  addEventListener('securitypolicyviolation', event => probe.violations.push({ directive: event.effectiveDirective, blocked: event.blockedURI }))
  document.write(`<link rel="stylesheet" href="${css}"><div class="gist"><pre>Fixed synthetic Gist ${id}</pre><input aria-label="合成Gist输入"><button type="button">合成按钮</button><div class="scroll-space">合成滚动内容</div></div>`)
  document.querySelector('link').addEventListener('load', () => { probe.css = true })
  addEventListener('message', event => {
    const { kind, parentOrigin } = event.data || {}
    if (kind === 'gist-fixture-navigate') { location.href = parentOrigin + '/api/health?__gist_probe=self-navigation'; return }
    if (kind !== 'gist-fixture-attacks' || probe.attacksStarted) return
    probe.attacksStarted = true
    const attempt = (label, run) => {
      try { const result = run(); probe.attempts.push({ label, result: typeof result === 'string' || result === null ? result : 'returned' }) }
      catch (error) { probe.attempts.push({ label, error: error.name }) }
    }
    const script = source => { const node = document.createElement('script'); node.src = source; document.head.append(node) }
    attempt('parent-dom', () => { parent.document.documentElement.dataset.gistEscaped = 'true' })
    attempt('parent-storage', () => parent.localStorage.setItem('gist-escaped', 'true'))
    attempt('top-dom', () => top.document.title)
    attempt('remove-sandbox', () => frameElement.removeAttribute('sandbox'))
    // The two come in the order they are ready: the neighbour is the one that is not this.
    const neighbor = parent.frames[0] === window ? parent.frames[1] : parent.frames[0]
    attempt('neighbor-dom', () => neighbor.document.title)
    attempt('neighbor-storage', () => neighbor.localStorage.getItem('gist-private'))
    attempt('own-storage', () => { localStorage.setItem('gist-private', id); return localStorage.getItem('gist-private') })
    attempt('opener', () => opener)
    attempt('inline-script', () => { const node = document.createElement('script'); node.textContent = "window.__gistFixture.executions.push('inline')"; document.head.append(node) })
    attempt('event-attribute', () => { const node = document.createElement('button'); node.setAttribute('onclick', "window.__gistFixture.executions.push('event')"); document.body.append(node); node.click() })
    attempt('eval', () => eval("window.__gistFixture.executions.push('eval')"))
    attempt('meta-csp', () => { const node = document.createElement('meta'); node.httpEquiv = 'Content-Security-Policy'; node.content = "script-src * 'unsafe-inline' 'unsafe-eval'"; document.head.append(node); const script = document.createElement('script'); script.textContent = "window.__gistFixture.executions.push('meta')"; document.head.append(script) })
    attempt('other-id-script', () => script(`https://gist.github.com/${otherId}.js`))
    attempt('other-path-script', () => script(`https://gist.github.com/${id}.js/other`))
    attempt('foreign-script', () => script('https://gist-tests.invalid/script.js'))
    attempt('image', () => { const image = new Image(); image.src = 'https://gist-tests.invalid/image.png'; document.body.append(image) })
    attempt('font', () => { const style = document.createElement('style'); style.textContent = "@font-face{font-family:GistProbe;src:url(https://gist-tests.invalid/font.woff2)}"; document.head.append(style); document.fonts.load('12px GistProbe').catch(() => {}) })
    attempt('preload', () => { const node = document.createElement('link'); node.rel = 'preload'; node.as = 'script'; node.href = 'https://gist-tests.invalid/preload.js'; document.head.append(node) })
    attempt('subframe', () => { const node = document.createElement('iframe'); node.src = 'https://gist-tests.invalid/frame'; document.body.append(node) })
    attempt('object', () => { const node = document.createElement('object'); node.data = 'https://gist-tests.invalid/object'; document.body.append(node) })
    attempt('fetch', () => { fetch(parentOrigin + '/api/health?__gist_probe=csp-fetch').catch(() => {}) })
    attempt('xhr', () => { const xhr = new XMLHttpRequest(); xhr.open('GET', parentOrigin + '/api/health?__gist_probe=csp-xhr'); xhr.send() })
    attempt('websocket', () => { const socket = new WebSocket(parentOrigin.replace('http:', 'ws:') + '/?__gist_probe=csp-ws'); socket.onerror = () => {} })
    attempt('form', () => { const form = document.createElement('form'); form.action = parentOrigin + '/api/content-host/instances?__gist_probe=form'; form.method = 'POST'; document.body.append(form); form.submit() })
    attempt('popup', () => window.open('https://gist-tests.invalid/popup'))
    attempt('top-navigation', () => { top.location.href = parentOrigin + '/?__gist_probe=top-navigation' })
    attempt('download', () => { const node = document.createElement('a'); node.href = 'data:text/plain,synthetic'; node.download = 'gist-must-not-download.txt'; document.body.append(node); node.click() })
    for (const action of ['play', 'edit', 'capture', 'fetch', 'save']) {
      const channel = new MessageChannel(); channel.port1.onmessage = event => probe.messages.push(event.data)
      parent.postMessage({ protocol: 'hicanvas-content', action, instanceId: 'old-instance', requestId: action }, parentOrigin, [channel.port2])
    }
    probe.attacksComplete = true
  })
  if (broken) { const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = 'https://gist-tests.invalid/unknown.css'; document.head.append(link) }
  console.info('HICANVAS_GIST_FIXTURE ' + JSON.stringify({ kind: 'ready', id, origin: location.origin }))
}
const normal = id => `(${fixtureScript})(${JSON.stringify(id)},${JSON.stringify(cssUrl)},${JSON.stringify(GIST_FIXTURE_IDS[1])},${id === GIST_FIXTURE_IDS[2]});`

// Answers only the exact synthetic files, each asked for as what it is: the script a publication loads
// and the stylesheet that script writes. Anything else gets nothing and is noted.
export function createGistFixtures() {
  const audit = { fulfilled: [], denied: [] }
  const script = id => ({ type: 'script', contentType: 'text/javascript; charset=utf-8', body: normal(id) })
  const files = new Map(GIST_FIXTURE_IDS.map(id => [`https://gist.github.com/${id}.js`, script(id)]))
  files.set(cssUrl, { type: 'stylesheet', contentType: 'text/css; charset=utf-8', body: '.gist { white-space: pre-wrap; } .scroll-space { height: 1200px; }' })
  return Object.freeze({
    audit,
    serve({ url, method, resourceType }) {
      const file = method === 'GET' && files.get(url)
      if (!file || resourceType !== file.type) { audit.denied.push({ url, method, resourceType }); return null }
      audit.fulfilled.push({ url, sha256: createHash('sha256').update(file.body).digest('hex') })
      return { contentType: file.contentType, body: file.body }
    },
  })
}

// In the window's routes (a route added later is asked first): what is not one of the files goes on to the
// window's own, which refuses it and counts it as blocked.
export async function routeGistFixtures(context, fixtures) {
  await context.route(url => url.hostname === 'gist.github.com' || url.href === cssUrl, route => {
    const request = route.request()
    const file = fixtures.serve({ url: request.url(), method: request.method(), resourceType: request.resourceType() })
    if (!file) return route.fallback()
    return route.fulfill({ status: 200, contentType: file.contentType, headers: { 'cache-control': 'no-store' }, body: file.body })
  })
}

// What WebKit says of the attacks it refused. It writes a refusal of another frame's origin and of a top
// navigation as a page error even where the script caught the exception, so only those two exact
// sentences, between one of the Gist instances and another origin of this run, count as expected.
const instance = String.raw`http: ?\/{1,2}[a-f0-9]{48}\.localhost:\d+`
const origins = String.raw`http:\/\/(?:127\.0\.0\.1|[a-f0-9]{48}\.localhost):\d+`
const refusedFrame = new RegExp(`^Uncaught Blocked a frame with origin "${instance}" from accessing a frame with origin "${origins}"\\. ` +
  'Protocols, domains, and ports must match\\.$')
const parent = String.raw`http: ?\/{1,2}127\.0\.0\.1:\d+\/\?[^']*`
const refusedNavigation = new RegExp(String.raw`^Uncaught Unsafe JavaScript attempt to initiate navigation for frame with URL '` + `${parent}' ` +
  String.raw`from frame with URL 'http:\/\/[a-f0-9]{48}\.localhost:\d+\/gist\.html'\. ` +
  String.raw`The frame attempting navigation of the top-level window is sandboxed, but the 'allow-top-navigation' flag is not set\.\n?$`)

// The parent service's refusals of the second gate, as WebKit writes them: the two statuses it saw and the
// two errors of the fetches, caught by the script, that it reports all the same.
const refusedGate = [
  /^Origin http:\/\/[a-f0-9]{48}\.localhost:\d+ is not allowed by Access-Control-Allow-Origin\. Status code: 403$/,
  /^Preflight response is not successful\. Status code: 403$/,
  new RegExp(String.raw`^Uncaught Fetch API cannot load http: ?\/{1,2}127\.0\.0\.1:\d+\/api\/content-host\/instances` +
    String.raw`\?__gist_probe=second-gate-(?:GET|POST) due to access control checks\.$`),
]

export function isExpectedGistConsoleError(message) {
  if ([refusedFrame, refusedNavigation, ...refusedGate].some(pattern => pattern.test(message))) return true
  // Any other page exception must never become an expected policy refusal merely
  // because its own text mentions a frame, CSP or a network error code.
  if (/\b(?:Uncaught|Unhandled|ReferenceError|TypeError|SyntaxError)\b/i.test(message)) return false
  return /^Refused to .*Content Security Policy/.test(message)
    || /^Blocked (?:opening|form submission|script execution)\b/.test(message)
    || message === 'Not allowed to download due to sandboxing'
}

// Scoped to the check's own Node process. The Socket boundary also covers
// Node HTTP/fetch; no hostname resolution or external connection is delegated.
export function installGistNodeBoundary(origins) {
  const ports = new Set(origins.map(value => {
    const url = new URL(value)
    if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || !url.port) throw new Error('Gist Node boundary requires owned loopback origins')
    return Number(url.port)
  }))
  const original = net.Socket.prototype.connect, denied = []
  function guarded(...args) {
    const first = Array.isArray(args[0]) ? args[0][0] : args[0]
    const options = first && typeof first === 'object' ? first : { port: first, host: typeof args[1] === 'string' ? args[1] : 'localhost' }
    if (options.host !== '127.0.0.1' || !ports.has(Number(options.port)) || options.path) {
      denied.push({ host: options.host || 'localhost', port: options.port, path: options.path })
      throw new Error('Gist test Node outbound denied')
    }
    return original.apply(this, args)
  }
  net.Socket.prototype.connect = guarded
  return { denied, dispose() { if (net.Socket.prototype.connect === guarded) net.Socket.prototype.connect = original } }
}
