import './test-sandbox.mjs'
import { mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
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
await mkdir(output, { recursive: true })
const runtime = await mkdtemp(join(output, 'runtime-'))
let preview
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
    const manifest = join(runtime, 'manifest.json'), result = join(output, 'result.json')
    const counts = share.manifest.counts ?? elementCounts, galleries = share.manifest.galleries ?? allGalleries
    await writeFile(manifest, JSON.stringify({ url: preview.url, output, result, galleryOnly: true, counts, galleries }))
    // On the 5000 board Playwright's WebKit on this Mac crashed its page more often than not, in its
    // top compiler tier (JSC FTL, #718). Off for this window: it changes speed, not what is drawn.
    process.env.JSC_useFTLJIT = process.env.__XPC_JSC_useFTLJIT = 'false'
    // Unshared, every section runs one after another; the 5000 board alone takes over a minute.
    const code = await runWebKitSuite(manifest, { timeout: 600000, late: '图库窗口验证超过 600 秒。' })
    if (code !== 0) throw new Error(`图库窗口验证失败（${code}），详见 ${result}。`)
    clock.done()
    console.log(`结果与截图：${output}`)
  }
} finally {
  try { await preview?.close() } finally { await rm(runtime, { recursive: true, force: true }) }
}
