// The checks of the shared suite table (native-suites.mjs) in WebKit (#622, ADR 0025). Run as a
// script, it does for one manifest what electron.mjs does in Electron, with a WebKit page standing
// in for each window; a check starts it with runWebKitSuite. Suites move over a few at a time:
// one that has not refuses to run here.
import { spawn } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { launchWebKit, newWebKitPage } from '../webkit-page.mjs'
import { selectNativeSuite } from './native-suites.mjs'
import { runNativeSuite } from './native-suite-runner.mjs'

const here = fileURLToPath(import.meta.url)

// Runs the suite `manifest` (a file) names in its own process to its end: its exit code. One still
// running after `timeout` ms, or when this process is told to stop, is stopped (Playwright closes
// its browser on SIGTERM; SIGKILL two seconds later) and the run fails saying why. `started` is told
// the process's id (a suite's report may name it).
export function runWebKitSuite(manifest, { timeout, late, started }) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [here, manifest], { stdio: 'inherit' })
    started?.(child.pid)
    let reason = null, hard = null
    const stop = why => {
      reason ??= why
      if (child.exitCode !== null || child.signalCode !== null) return
      child.kill('SIGTERM'); hard ??= setTimeout(() => child.kill('SIGKILL'), 2000)
    }
    const timer = setTimeout(() => stop(late), timeout)
    const signals = { SIGINT: () => stop('检查被中断。'), SIGTERM: () => stop('检查被中断。') }
    for (const [signal, handler] of Object.entries(signals)) process.on(signal, handler)
    const done = () => { clearTimeout(timer); clearTimeout(hard); for (const [signal, handler] of Object.entries(signals)) process.off(signal, handler) }
    child.once('error', error => { done(); reject(error) })
    child.once('close', code => {
      done()
      if (!reason) return resolve(code)
      if (reason === '检查被中断。') process.exitCode = 130
      reject(new Error(reason))
    })
  })
}

// A window as electron.mjs makes one: 1280 by 800, its own storage, no permissions (WebKit gives
// none unless asked), requests only to the preview and what it serves, and what goes wrong in its
// page counted as an error. With `guardEffects` what the page would do outside itself (a dialog,
// printing, a download) is stopped and counted with the blocked, as the focus check's Electron
// launch stopped the native ones. With an `audit` (the SVG security sample's) every request but
// its expected document is counted there, and what the page says and stops goes there, not to the
// suite's: as electron.mjs's createWindow with one.
async function openWindow(browser, { origin, contentPort, errors, blocked, guardEffects, audit = null }) {
  const opened = await newWebKitPage(browser, { width: 1280, height: 800 }), contents = opened.page
  if (guardEffects) {
    await opened.context.exposeFunction('__hicanvasEffect', name => { blocked.push(name) })
    await opened.context.addInitScript(() => { window.print = () => window.__hicanvasEffect('print') })
    opened.playwright.on('dialog', dialog => { blocked.push(`dialog ${dialog.type()}`); dialog.dismiss().catch(() => {}) })
    opened.playwright.on('download', download => { blocked.push('download'); download.cancel().catch(() => {}) })
  }
  const expected = request => request.isNavigationRequest() && request.frame() === opened.playwright.mainFrame() && request.url() === audit.expectedDocument
  await opened.context.route(() => true, route => {
    const url = new URL(route.request().url())
    const content = /^[a-f0-9]{48}\.localhost$/.test(url.hostname) && Number(url.port) === contentPort
    if (audit && ['http:', 'https:', 'file:', 'ws:', 'wss:'].includes(url.protocol) && !expected(route.request())) audit.requests.push(url.href)
    if (url.origin === origin || content) return route.continue()
    ;(audit?.blocked || blocked).push(url.href)
    return route.abort()
  })
  contents.on('console-message', detail => {
    if (audit && detail.message.includes('HICANVAS_SVG_EXEC')) audit.executions.push(detail.message)
    if (detail.level === 'error') (audit?.errors || errors).push(detail.message.slice(0, 500))
  })
  contents.on('render-process-gone', (_event, detail) => errors.push(`renderer gone: ${detail.reason}`))
  let closed = false
  return {
    webContents: contents,
    // The page and its context themselves, for a suite's preparation that needs more than Electron's.
    playwright: opened.playwright, context: opened.context,
    loadURL: url => contents.loadURL(url),
    isDestroyed: () => closed,
    destroy: () => { closed = true; return opened.close() },
    // The size of the page, as Electron's setContentSize: once what was asked before it is done.
    setContentSize: (width, height) => { contents.settled().then(() => opened.playwright.setViewportSize({ width, height })).catch(() => {}) },
    // The system's light or dark ('system' for neither), as Electron's nativeTheme.themeSource.
    systemTheme: source => contents.settled().then(() => opened.playwright.emulateMedia({ colorScheme: source === 'system' ? null : source })),
  }
}

async function run(file) {
  const manifest = JSON.parse(await readFile(file, 'utf8')), origin = new URL(manifest.url).origin
  if (!origin.startsWith('http://127.0.0.1:')) throw new Error('仅允许本机合成预览。')
  const suite = selectNativeSuite(manifest)
  if (!suite || suite.legacy) throw new Error(`这项检查还没搬到 WebKit：${JSON.stringify(Object.keys(manifest).filter(key => key.endsWith('Only')))}`)
  // Only the full renderer preview hosts isolated content; the interaction previews refuse to say.
  let { contentPort } = manifest
  if (!contentPort) { const health = await fetch(`${origin}/api/health`); if (health.ok) contentPort = (await health.json()).contentHost?.port }
  const samples = [], errors = [], blocked = [], browser = await launchWebKit()
  let window = null
  try {
    await runNativeSuite(suite, {
      manifest, samples, errors, blocked, engine: 'webkit',
      // A window with an audit is a side window its sample closes; the suite's stays the one pictured.
      createWindow: async (_key, audit) => {
        const opened = await openWindow(browser, { origin, contentPort, errors, blocked, guardEffects: manifest.guardEffects, audit })
        return audit ? opened : (window = opened)
      },
    })
    return 0
  } catch (error) {
    await writeFile(manifest.result, JSON.stringify({ error: error.stack, samples, errors, blocked }, null, 2))
    const picture = window && !window.isDestroyed() ? window.webContents.capturePage() : Promise.reject()
    await picture.then(image => writeFile(join(manifest.output, 'failure.png'), image.toPNG())).catch(() => {})
    console.error(error)
    return 1
  } finally { await browser.close() }
}

// Ends at once with the result written, as Electron's app.exit does, whatever a suite left waiting.
if (process.argv[1] === here) process.exit(await run(process.argv.at(-1)))
