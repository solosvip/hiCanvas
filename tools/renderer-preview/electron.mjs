import { app, BrowserWindow, clipboard } from 'electron'
import { installCaptureRetry } from './capture-retry.mjs'
import { selectNativeSuite } from './native-suites.mjs'
import { runNativeSuite } from './native-suite-runner.mjs'
import { allowGistFixtureRequest } from './gist-fixtures.mjs'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { cameraLayoutProbe as probeCameraLayout } from './camera-layout-guard.mjs'
import { handleSmoke } from './handle-smoke.mjs'
import { selectionSmoke } from './selection-smoke.mjs'
import { measureSelectionPointer } from './selection-perf.mjs'
import { externalSamples } from './external-samples.js'
import {filmSmoke} from '../content-host/film-smoke.mjs'
import {channelSmoke} from '../content-host/channel-smoke.mjs'
import { embedsSmoke, prepareEmbedsProbe } from './embeds-smoke.mjs'
import { collectAfterEachLoad } from './renderer-memory.mjs'
import { resolveEmbedUrl } from '../../model/index.js'

import { prepareNodeTextLayout } from '../../server/text-layout.mjs'
installCaptureRetry(app)
// The layout the checks compare Chromium's pages with follows Chromium (#709).
prepareNodeTextLayout({ engine: 'chromium' })

const manifest = JSON.parse(await readFile(process.argv.at(-1), 'utf8'))
collectAfterEachLoad(app)
const origin = new URL(manifest.url).origin
if (!origin.startsWith('http://127.0.0.1:')) throw new Error('仅允许本机合成预览。')
app.setName('hiCanvas renderer smoke')
app.setPath('userData', manifest.profile)
app.setPath('sessionData', manifest.profile)
if (process.platform === 'darwin') app.setActivationPolicy('prohibited')
app.on('window-all-closed', () => {})
const samples = [], errors = [], blocked = [], simulated = []
const fakeSources = new Map(externalSamples.flatMap(sample => { const src = resolveEmbedUrl(sample.input)?.src; return src ? [[new URL(src).href.split('#')[0], sample.id]] : [] }))
let window,contentPort=manifest.contentPort
const evaluate = code => window.webContents.executeJavaScript(code)
async function state() { return evaluate('window.__HICANVAS_RENDERER_PREVIEW__?.getState()') }
async function until(predicate) {
  const end = Date.now() + 30000
  while (Date.now() < end) { const value = await predicate(); if (value) return value; await delay(20) }
  throw new Error('等待渲染器就绪超时。')
}
const check = (condition, message) => { if (!condition) throw new Error(message) }
const cameraLayoutProbe = selected => probeCameraLayout(window, selected)
function createWindow(key, audit = null, adapterFactory = null) {
  const target = new BrowserWindow({ show: false, width: 1280, height: 800, useContentSize: true, webPreferences: { offscreen: true, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, partition: `renderer-${process.pid}-${key}` } })
  const adapter = adapterFactory?.({ key, manifest, session: target.webContents.session })
  target.webContents.session.webRequest.onBeforeRequest((details, callback) => {
    const service = fakeSources.get(details.url)
    if (service && details.resourceType === 'subFrame') {
      simulated.push({ service, source: details.url, local: `${origin}/tools/renderer-preview/fake-embed.html?service=${service}` })
      callback({ redirectURL: `${origin}/tools/renderer-preview/fake-embed.html?service=${service}` }); return
    }
    const url = new URL(details.url), contentAllowed = (manifest.scriptUrl && url.origin === new URL(manifest.scriptUrl).origin || /^[a-f0-9]{48}\.localhost$/.test(url.hostname) && Number(url.port) === contentPort), allowed = contentAllowed || url.origin === origin || url.protocol === 'ws:' && url.host === new URL(origin).host || ['data:', 'blob:'].includes(url.protocol) || allowGistFixtureRequest(adapter, details)
    if (audit && ['http:', 'https:', 'file:', 'ws:', 'wss:'].includes(url.protocol) && !(details.resourceType === 'mainFrame' && details.url === audit.expectedDocument)) audit.requests.push(details.url)
    if (!allowed) (audit?.blocked || blocked).push(details.url)
    callback({ cancel: !allowed })
  })
  target.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
  target.webContents.on('console-message', detail => { if (audit && detail.message.includes('HICANVAS_SVG_EXEC')) audit.executions.push(detail.message); if (detail.level === 'error') (audit?.errors || errors).push(detail.message.slice(0, 500)) })
  target.webContents.on('render-process-gone', (_event, detail) => errors.push(`renderer gone: ${detail.reason}`))
  return target
}

async function run() {
  // Only the full renderer preview hosts isolated content and answers
  // /api/health. The interaction previews behind the native *-check entries
  // refuse it (403, empty body); they have no content port to allow.
  if (!contentPort) { const health = await fetch(origin + '/api/health'); if (health.ok) contentPort = (await health.json()).contentHost?.port }
  try {
    app.dock?.hide()
    if (await runNativeSuite(selectNativeSuite(manifest), {
      manifest, samples, errors, blocked, clipboard, cameraLayoutProbe,
      // A window with an audit (the SVG security sample's) is a side window it closes itself.
      createWindow: (key, audit) => audit ? createWindow(key, audit) : (window = createWindow(key)),
    })) {
      window.destroy(); app.exit(0); return
    }
    if (manifest.embedsOnly) {
      const clipboardCalls = [], guarded = [], clipboardGuards = new Map()
      for (const name of Object.getOwnPropertyNames(clipboard)) if (typeof clipboard[name] === 'function') {
        const denied = () => { clipboardCalls.push(name); throw new Error(`System clipboard blocked: ${name}`) }
        Object.defineProperty(clipboard, name, { value: denied }); guarded.push(name); clipboardGuards.set(name, denied)
      }
      check(guarded.includes('readText') && guarded.includes('writeText') && [...clipboardGuards].every(([name, denied]) => clipboard[name] === denied), '主进程剪贴板接口未锁住，拒绝调用原生方法')
      try { clipboard.readText() } catch { /* Explicit red probe, never a native call. */ }
      check(clipboardCalls.length === 1, '主进程剪贴板报错桩红例失败')
      const mainProof = clipboardCalls.splice(0)
      window = createWindow('embed-editing', null, selectNativeSuite(manifest).windowAdapter)
      const browserProof = await prepareEmbedsProbe(window)
      await window.loadURL(`${manifest.url}/?gallery=embed-editing&edgeScrolling=0`)
      await until(async () => { const s = await state(); if (s?.error) throw new Error(s.error); return s?.ready })
      samples.push({ embeds: await embedsSmoke(window, manifest.output, { createWindow, runGist: selectNativeSuite(manifest).gist }) })
      check(simulated.some(item => item.service === 'G06' && item.local === `${origin}/tools/renderer-preview/fake-embed.html?service=G06`), '编码后的Figma没有指向本地假页')
      check(!errors.length && !blocked.length && !clipboardCalls.length, JSON.stringify({ errors, blocked, clipboardCalls }))
      await writeFile(manifest.result, JSON.stringify({ pid: process.pid, fingerprint: manifest.fingerprint, samples, mainProof, browserProof, guarded, errors, blocked, simulated, clipboardCalls, runtime: process.versions }, null, 2)); window.destroy(); app.exit(0); return
    }
    if(manifest.contentFilmOnly){
      window=createWindow('content-film')
      const result=await filmSmoke(window,manifest)
      check(blocked.length===0,`影片回归不应请求公网：${blocked.join('; ')}`)
      check(errors.length===0,`影片回归控制台错误：${errors.join('; ')}`)
      await writeFile(manifest.result,JSON.stringify({...result,errors,blocked,runtime:process.versions},null,2))
      window.destroy();app.exit(0);return
    }
    if(manifest.contentChannelOnly){
      window=createWindow('content-channel')
      const result=await channelSmoke(window,manifest,()=>createWindow('channel-preview'))
      check(blocked.length===0,`实例通道冒烟不应请求公网：${blocked.join('; ')}`)
      check(errors.length===0,`实例通道冒烟控制台错误：${errors.join('; ')}`)
      await writeFile(manifest.result,JSON.stringify({...result,errors,blocked,runtime:process.versions},null,2))
      window.destroy();app.exit(0);return
    }
    if (manifest.selectionOnly) {
      window = createWindow('selection')
      await window.loadURL(`${manifest.url}/?count=500`)
      await until(async () => { const s = await state(); if (s?.error) throw new Error(s.error); return s?.ready })
      // Handles undo their edits before the existing selection workflow starts.
      samples.push({ handles: await handleSmoke(window, manifest.output), selection: await selectionSmoke(window, manifest.output, { persistent: true }) })
      window.destroy(); window = createWindow('selection-perf')
      await window.loadURL(`${manifest.url}/?count=5000`)
      await until(async () => { const s = await state(); if (s?.error) throw new Error(s.error); return s?.ready })
      samples.push({ count: 5000, pointer: await measureSelectionPointer(window) })
      check(!errors.length && !blocked.length, `浏览器错误／外部请求：${JSON.stringify({ errors, blocked })}`)
      await writeFile(manifest.result, JSON.stringify({ samples, errors, blocked, runtime: process.versions }, null, 2))
      window.destroy(); app.exit(0); return
    }
    // The gallery window of the browser regression is gallery-smoke.mjs, in WebKit (#718).
    throw new Error(`没有要跑的检查：${Object.keys(manifest).join(', ')}`)
  } catch (error) {
    await writeFile(manifest.result, JSON.stringify({ error: error.stack, samples, errors, blocked, simulated }, null, 2))
    if (window && !window.isDestroyed()) { window.webContents.invalidate(); await writeFile(join(manifest.output, 'failure.png'), (await window.webContents.capturePage()).toPNG()) }
    window?.destroy(); console.error(error); app.exit(1)
  }
}
app.whenReady().then(run).catch(error => { console.error(error); app.exit(1) })
