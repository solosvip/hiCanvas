import './test-sandbox.mjs'
import { spawnElectron } from './electron-launch.mjs'
import { access, mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { constants } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runContentHostSmoke } from './content-host-smoke.mjs'
import { startRendererPreview } from './renderer-preview.mjs'
import { runCanvasExportSmoke } from './renderer-preview/export-check.mjs'
import { runFlattenSmoke } from './renderer-preview/flatten-check.mjs'
import { caseClock, partFolder } from './renderer-preview/native-part.mjs'
import { allGalleries, elementCounts, smokeShare } from './renderer-preview/smoke-sections.mjs'
import { runWebKitSuite } from './renderer-preview/webkit-suite.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const output = partFolder(join(root, '.scratch/renderer-smoke')), share = smokeShare()
// Resolve an already installed runtime directly. The npm launcher may otherwise
// download Electron on first execution, which this verification must not do.
const electronDir = join(root, 'node_modules/electron')
const executable = process.env.HICANVAS_TEST_ELECTRON || join(electronDir, 'dist', (await readFile(join(electronDir, 'path.txt'), 'utf8')).trim())
await access(executable, constants.X_OK)
await mkdir(output, { recursive: true })
const runtime = await mkdtemp(join(output, 'runtime-'))
let preview, child, childClosed
try {
  // A share runs only its sections (#321); the whole check runs them all.
  // The sections outside the gallery window say how long they took (#368); the window's
  // own sections are timed inside it, and `window` is the whole of it, start-up included.
  const clock = caseClock('renderer-smoke')
  if (share.content) { clock.start('content'); await runContentHostSmoke() }
  if (share.export) { clock.start('export'); await runCanvasExportSmoke() }
  if (share.flatten) { clock.start('flatten'); await runFlattenSmoke() }
  clock.done()
  if (share.window) {
    clock.start('window')
    preview = await startRendererPreview({ geometryFixtures: true, watch: false })
    const manifest = join(runtime, 'manifest.json')
    // The 500 count is still Electron's (#709); every other section opens in WebKit (#718).
    const counts = share.manifest.counts ?? elementCounts, galleries = share.manifest.galleries ?? allGalleries
    const moved = counts.filter(count => count !== 500)
    if (moved.length || galleries.length) {
      const result = join(output, 'result.json')
      await writeFile(manifest, JSON.stringify({ url: preview.url, output, result, galleryOnly: true, counts: moved, galleries }))
      // On the 5000 board Playwright's WebKit on this Mac crashed its page more often than not, in its
      // top compiler tier (JSC FTL, #718). Off for this window: it changes speed, not what is drawn.
      process.env.JSC_useFTLJIT = process.env.__XPC_JSC_useFTLJIT = 'false'
      const code = await runWebKitSuite(manifest, { timeout: 300000, late: '图库窗口验证超过 300 秒。' })
      if (code !== 0) throw new Error(`图库窗口验证失败（${code}），详见 ${result}。`)
    }
    const stayed = counts.filter(count => count === 500), result = join(output, 'result-500.json')
    const electron = { url: preview.url, profile: join(runtime, 'profile'), output, result, counts: stayed, galleries: [] }
    if (stayed.length) await writeFile(manifest, JSON.stringify(electron))
    const code = !stayed.length ? 0 : await new Promise((accept, reject) => {
      child = spawnElectron(executable, [resolve(root, 'tools/renderer-preview/electron.mjs'), manifest], { cwd: root })
      childClosed = new Promise(resolve => child.once('close', resolve))
      // Each merged gallery adds settled native captures (#139), and the full
      // geometry/color-response ABA checks add more (#104); a loaded machine pushed
      // the run past 120 s, and the formatted text comparison (#262) adds about 20 s.
      // Keep every assertion, allow the complete run to finish.
      let timedOut = false
      const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL') }, 300000)
      child.once('error', error => { clearTimeout(timer); reject(error) })
      child.once('close', code => { clearTimeout(timer); timedOut ? reject(new Error('离屏验证超过 300 秒。')) : accept(code) })
    })
    if (code !== 0) throw new Error(`离屏验证失败（${code}），详见 ${result}。`)
    clock.done()
    console.log(`结果与截图：${output}`)
  }
} finally {
  if (child && child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
  await childClosed
  try { await preview?.close() } finally { await rm(runtime, { recursive: true, force: true }) }
}
