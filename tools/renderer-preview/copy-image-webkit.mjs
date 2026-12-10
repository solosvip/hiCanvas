import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { allowedRequest, boundarySource, holdClipboardKeys, lockNodeNetwork, proveBoundary } from './copy-image-smoke.mjs'

// The copy-image check's page in WebKit (#622), as copy-image-electron.mjs's window: the boundary
// (copy-image-smoke.mjs) is a script of its context, which runs in every frame of every origin before
// the frame's own, and reports through a binding of the context. There is no main process to lock:
// what the page could do outside itself in WebKit is a dialog, a download, a window or a page of its
// own, the network, and the clipboard keys (⌘C, ⌘X, ⌘V), which the driver refuses besides
// (webkit-page.mjs); each is stopped and counted here. The check's own process reaches no network.
export async function prepareCopyImageWebKit({ createWindow, errors, manifest, printSandbox = null }) {
  const blocked = [], frames = [], proof = [], pending = new Set()
  const denied = name => { blocked.push(name); throw new Error(`COPY_IMAGE_DENIED:${name}`) }
  // Never continue to product input after a silently escaped async failure.
  const fatal = error => {
    const record = JSON.stringify({ error: String(error?.stack || error), blocked, errors, frames })
    void writeFile(join(manifest.output, 'fatal.json'), record).finally(() => process.exit(1))
  }
  process.on('uncaughtException', fatal); process.on('unhandledRejection', fatal)
  lockNodeNetwork({ denied, blocked, proof })
  const window = await createWindow('copy-image'), wc = window.webContents, page = window.playwright
  const origin = new URL(manifest.url).origin, port = new URL(origin).port
  page.on('dialog', dialog => { blocked.push(`dialog ${dialog.type()}`); dialog.dismiss().catch(() => {}) })
  page.on('download', download => { blocked.push('native-download'); download.cancel().catch(() => {}) })
  wc.setWindowOpenHandler(({ url }) => { blocked.push(`window:${url}`); return { action: 'deny' } })
  wc.on('before-input-event', holdClipboardKeys)
  wc.on('will-navigate', (event, url) => { event.preventDefault(); blocked.push(`navigation:${url}`) })
  // Over the window's own (later routes come first): this page may also reach localhost.
  await window.context.route(() => true, route => {
    if (allowedRequest(route.request().url(), port)) return route.continue()
    blocked.push(`network:${route.request().url()}`)
    return route.abort()
  })
  await window.context.exposeBinding('__copyImageBoundary', ({ frame }, payload) => {
    const value = JSON.parse(payload)
    if (value.denied) blocked.push(value.denied)
    if (value.error) errors.push(value.error)
    // A child frame's boundary is in before its scripts run: nothing to resume, unlike Electron's.
    if (value.ready && frame !== page.mainFrame()) frames.push({ id: frames.length + 1, ready: true, resumed: true, url: value.url })
  })
  await window.context.addInitScript(boundarySource(printSandbox))
  await window.loadURL(`${origin}/__export_guard`)
  await proveBoundary({ evaluate: code => wc.executeJavaScript(code), blocked, errors, proof, pending, origin, inChild: async (probe, wait) => {
    await wait(() => frames.some(row => row.url.includes('localhost')))
    return page.frames().findLast(frame => frame.url().includes('localhost')).evaluate(probe)
  } })
  await writeFile(join(manifest.output, 'guard-proof.json'), JSON.stringify({ proof, frames }, null, 2))
  return { window, blocked, frames, proof, pending }
}
