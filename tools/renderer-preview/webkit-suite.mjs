// The checks of the shared suite table (native-suites.mjs) in WebKit (#622, ADR 0025). Run as a
// script, it runs the suite one manifest names, with a WebKit page standing in for each window; a
// check starts it with runWebKitSuite (webkit-process.mjs), or has its lane's program run it (webkit-lane.mjs).
// A manifest that names none refuses to run.
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { launchWebKit, newWebKitPage } from '../webkit-page.mjs'
import { askOutside } from '../webkit-requests.mjs'
import { resolveEmbedUrl } from '../../model/index.js'
import { externalSamples } from './external-samples.js'
import { selectNativeSuite } from './native-suites.mjs'
import { runNativeSuite } from './native-suite-runner.mjs'
import { prepareNodeTextLayout } from '../../server/text-layout.mjs'
import { EMBED_RELAY_HOST } from '../../content-channel/index.js'

const here = fileURLToPath(import.meta.url)
// The pages of the synthetic embed samples' providers (external-samples.js), each with its sample.
const providers = new Map(externalSamples.flatMap(sample => {
  const src = resolveEmbedUrl(sample.input)?.src
  return src ? [[new URL(src).href.split('#')[0], sample.id]] : []
}))
// A frame in the page asking for a provider's page: its sample, else nothing. An ask with no frame
// yet is a new window's, not a frame's.
function providerFrame(request, page) {
  const service = providers.get(request.url().split('#')[0])
  if (!service || !request.isNavigationRequest()) return null
  try {
    return request.frame() === page.mainFrame() ? null : service
  } catch {
    return null
  }
}

// A window of the checks: 1280 by 800, its own storage, no permissions (WebKit gives
// none unless asked), requests only to the preview and what it serves, and what goes wrong in its
// page counted as an error. With `guardEffects` what the page would do outside itself (a dialog,
// printing, a download) is stopped and counted with the blocked. With an `audit` (the SVG security sample's) every request but
// its expected document is counted there, and what the page says and stops goes there, not to the
// suite's. A frame's ask for a provider's page is turned down too, but noted in its
// `providerFrames`, not counted with the blocked: Playwright will not answer an ask with a redirect
// to a local page, and the checks here only need to know it was asked for.
async function openWindow(browser, { origin, contentPort, errors, blocked, guardEffects, audit = null }) {
  const opened = await newWebKitPage(browser, { width: 1280, height: 800 }), contents = opened.page
  if (guardEffects) {
    await opened.context.exposeFunction('__hicanvasEffect', name => { blocked.push(name) })
    await opened.context.addInitScript(() => { window.print = () => window.__hicanvasEffect('print') })
    opened.playwright.on('dialog', dialog => { blocked.push(`dialog ${dialog.type()}`); dialog.dismiss().catch(() => {}) })
    opened.playwright.on('download', download => { blocked.push('download'); download.cancel().catch(() => {}) })
  }
  const providerFrames = []
  const expected = request => request.isNavigationRequest() && request.frame() === opened.playwright.mainFrame() && request.url() === audit.expectedDocument
  // The preview's own, with what its page makes itself (blob:), and where it hosts content its publications and its page that
  // frames a player (#781).
  const hosted = `http://(?:[a-f0-9]{48}\\.localhost|${RegExp.escape(EMBED_RELAY_HOST)}):${contentPort}/`
  const inside = [`(?:blob:)?${RegExp.escape(origin)}/`, ...contentPort ? [hosted] : []].join('|'), own = new RegExp(`^(?:${inside})`)
  const decide = route => {
    const url = new URL(route.request().url())
    if (audit && ['http:', 'https:', 'file:', 'ws:', 'wss:'].includes(url.protocol) && !expected(route.request())) audit.requests.push(url.href)
    if (own.test(url.href)) return route.continue()
    const service = providerFrame(route.request(), opened.playwright)
    if (service) providerFrames.push({ service, url: url.href })
    else (audit?.blocked || blocked).push(url.href)
    return route.abort()
  }
  await (audit ? opened.context.route(() => true, decide) : askOutside(opened, inside, decide))
  contents.on('console-message', detail => {
    if (audit && detail.message.includes('HICANVAS_SVG_EXEC')) audit.executions.push(detail.message)
    if (detail.level === 'error') (audit?.errors || errors).push(detail.message.slice(0, 500))
  })
  contents.on('render-process-gone', (_event, detail) => errors.push(`renderer gone: ${detail.reason}`))
  // Before a page is opened, where the preview's are: a check goes on from there to its first board.
  const { getURL } = contents
  contents.getURL = () => {
    const at = getURL()
    return at === 'about:blank' ? `${origin}/` : at
  }
  let closed = false
  return {
    webContents: contents,
    // The page and its context themselves, for a suite's preparation that needs more than Electron's.
    playwright: opened.playwright, context: opened.context, providerFrames,
    loadURL: url => contents.loadURL(url),
    isDestroyed: () => closed,
    destroy: () => { closed = true; return opened.close() },
    // The size of the page, as Electron's setContentSize. Nobody has to wait for it: what comes after it does, and says
    // so if it failed.
    setContentSize: (width, height) => contents.resize(width, height).catch(() => {}),
    // The system's light or dark ('system' for neither), as Electron's nativeTheme.themeSource.
    systemTheme: source => contents.settled().then(() => opened.playwright.emulateMedia({ colorScheme: source === 'system' ? null : source })),
  }
}

// `kept`: a browser that stays open, whose pages the caller closes; else one opened for this suite alone.
export async function runSuite(file, kept) {
  // The text layout the checks compare the page with, WebKit's (#709).
  prepareNodeTextLayout({ engine: 'webkit' })
  const manifest = JSON.parse(await readFile(file, 'utf8')), origin = new URL(manifest.url).origin
  if (!origin.startsWith('http://127.0.0.1:')) throw new Error('仅允许本机合成预览。')
  const suite = selectNativeSuite(manifest)
  if (!suite) throw new Error(`这项检查还没搬到 WebKit：${JSON.stringify(Object.keys(manifest).filter(key => key.endsWith('Only')))}`)
  // Only the full renderer preview hosts isolated content; the interaction previews refuse to say.
  let { contentPort } = manifest
  if (!contentPort) { const health = await fetch(`${origin}/api/health`); if (health.ok) contentPort = (await health.json()).contentHost?.port }
  const samples = [], errors = [], blocked = [], browser = kept ?? await launchWebKit()
  let window = null
  try {
    await runNativeSuite(suite, {
      manifest, samples, errors, blocked,
      // A window with an audit is a side window its sample closes; the suite's stays the one pictured.
      createWindow: async (_key, audit) => {
        const opened = await openWindow(browser, { origin, contentPort, errors, blocked, guardEffects: manifest.guardEffects, audit })
        return audit ? opened : (window = opened)
      },
    })
    return 0
  } catch (error) {
    await writeFile(manifest.result, JSON.stringify({ error: error.stack, samples, errors, blocked }, null, 2))
    console.error(error)
    // A page that answers nothing any more gives no picture either: it is not waited for until the check's time is up.
    const picture = window && !window.isDestroyed() ? window.webContents.capturePage() : Promise.reject()
    const kept = picture.then(image => writeFile(join(manifest.output, 'failure.png'), image.toPNG())).catch(() => {})
    await Promise.race([kept, delay(10000)])
    return 1
  } finally { if (!kept) await browser.close() }
}

// Ends at once with the result written, as Electron's app.exit does, whatever a suite left waiting.
if (process.argv[1] === here) process.exit(await runSuite(process.argv.at(-1)))
