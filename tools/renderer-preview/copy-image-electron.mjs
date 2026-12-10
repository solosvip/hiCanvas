import { app, clipboard, dialog, shell, net as electronNet } from 'electron'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { allowedRequest, boundarySource, holdClipboardKeys, lockFunctions, lockNodeNetwork, proveBoundary, refuses } from './copy-image-smoke.mjs'

const check = (condition, message) => { if (!condition) throw new Error(message) }

// The copy-image check's window in Electron, with the boundary (copy-image-smoke.mjs) in every frame
// before its scripts: the main process's clipboard, dialogs, shell and network refuse, as do the
// window's own copy and print; frames of other origins are held until theirs is in.
export async function prepareCopyImageProbe({ createWindow, errors, manifest, printSandbox = null }) {
  const blocked = [], frames = [], proof = [], pending = new Set()
  const denied = name => { blocked.push(name); throw new Error(`COPY_IMAGE_DENIED:${name}`) }
  lockFunctions(clipboard, 'clipboard', denied); lockFunctions(dialog, 'dialog', denied)
  lockFunctions(shell, 'shell', denied, ['openExternal', 'openPath', 'showItemInFolder'])
  lockFunctions(electronNet, 'electronNet', denied, ['request', 'fetch'])
  // Never continue to product input after a silently escaped async failure.
  const fatal = error => {
    const record = JSON.stringify({ error: String(error?.stack || error), blocked, errors, frames })
    void writeFile(join(manifest.output, 'fatal.json'), record).finally(() => app.exit(1))
  }
  process.on('uncaughtException', fatal); process.on('unhandledRejection', fatal)
  refuses('native-clipboard', () => clipboard.readText(), { blocked, proof })
  refuses('native-dialog', () => dialog.showErrorBox('synthetic', 'synthetic'), { blocked, proof })
  refuses('native-open', () => shell.openExternal('https://copy-denied.invalid'), { blocked, proof })
  lockNodeNetwork({ denied, blocked, proof })
  const window = createWindow('copy-image'), wc = window.webContents, debug = wc.debugger
  lockFunctions(wc, 'webContents', denied, ['copy', 'cut', 'paste', 'pasteAndMatchStyle', 'copyImageAt', 'print', 'printToPDF'])
  for (const name of ['copy', 'print']) {
    const before = blocked.length
    try { wc[name]() } catch {}
    check(blocked.length === before + 1, `native ${name} guard missing`); proof.push({ label: name, denied: blocked.pop() })
  }
  wc.on('context-menu', event => event.preventDefault())
  wc.on('before-input-event', holdClipboardKeys)
  wc.on('will-navigate', (event, url) => { event.preventDefault(); blocked.push(`navigation:${url}`) })
  wc.session.on('will-download', (event, item) => { event.preventDefault(); item.cancel(); blocked.push('native-download') })
  const origin = new URL(manifest.url).origin, port = new URL(origin).port
  wc.session.webRequest.onBeforeRequest((details, callback) => {
    const allowed = allowedRequest(details.url, port)
    callback({ cancel: !allowed }); if (!allowed) blocked.push(`network:${details.url}`)
  })
  await window.loadURL('about:blank'); debug.attach('1.3')
  async function setup(sessionId) {
    const send = (method, params = {}) => debug.sendCommand(method, params, sessionId)
    await send('Runtime.enable'); await send('Page.enable'); await send('Runtime.addBinding', { name: '__copyImageBoundary' })
    const registered = await send('Page.addScriptToEvaluateOnNewDocument', { source: boundarySource(printSandbox), runImmediately: true })
    await send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true, filter: [{ type: 'iframe' }, { exclude: true }] })
    if (!sessionId) return
    check(registered.identifier, 'Child boundary not registered')
    await send('Runtime.runIfWaitingForDebugger'); frames.find(row => row.id === sessionId).resumed = true
  }
  debug.on('message', (_event, method, params, sessionId) => {
    if (method === 'Target.attachedToTarget') {
      frames.push({ id: params.sessionId, ready: false, resumed: false }); pending.add(params.sessionId)
      const fail = error => { errors.push(error.message); if (!window.isDestroyed()) window.destroy() }
      void setup(params.sessionId).then(() => pending.delete(params.sessionId)).catch(fail)
    }
    if (method === 'Runtime.bindingCalled' && params.name === '__copyImageBoundary') {
      const value = JSON.parse(params.payload)
      if (value.denied) blocked.push(value.denied)
      if (value.error) errors.push(value.error)
      if (value.ready && sessionId) { const row = frames.find(row => row.id === sessionId); if (row) { row.ready = true; row.url = value.url } }
    }
  })
  await setup(); await debug.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true })
  await window.loadURL(`${origin}/__export_guard`)
  await proveBoundary({ evaluate: code => wc.executeJavaScript(code), blocked, errors, proof, pending, origin, inChild: async (probe, wait) => {
    await wait(() => !pending.size && frames.some(row => row.ready && row.resumed && row.url.includes('localhost')))
    const frame = frames.findLast(row => row.ready && row.url.includes('localhost'))
    return (await debug.sendCommand('Runtime.evaluate', { expression: probe, returnByValue: true }, frame.id)).result.value
  } })
  await writeFile(join(manifest.output, 'guard-proof.json'), JSON.stringify({ proof, frames }, null, 2))
  return { window, blocked, frames, proof, pending }
}
