import '../test-sandbox.mjs'
import { mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startInteractionPreview } from './service.mjs'
import { runWebKitSuite } from './webkit-process.mjs'

// The eraser with native pointer input, its marks read back from the screen, in WebKit (#622).
const root = fileURLToPath(new URL('../../', import.meta.url)), output = join(root, '.scratch/eraser-smoke')
await mkdir(output, { recursive: true })
const run = await mkdtemp(join(output, 'run-'))
let preview
try {
  preview = await startInteractionPreview({ port: Number(process.env.HICANVAS_ERASER_PORT || 43390), dataDir: join(run, 'data'), watch: false })
  const manifest = join(run, 'manifest.json')
  const eraserColorOnly = process.env.HICANVAS_ERASER_COLOR_ONLY === '1'
  await writeFile(manifest, JSON.stringify({ url: preview.url, output, result: join(output, 'result.json'), erasersOnly: true, eraserColorOnly }))
  const code = await runWebKitSuite(manifest, { timeout: 120000, late: '橡皮擦检查超时。' })
  if (code !== 0) throw new Error('橡皮擦检查失败，见 .scratch/eraser-smoke/result.json。')
  console.log(await readFile(join(output, 'result.json'), 'utf8'))
} finally { try { await preview?.close() } finally { await rm(run, { recursive: true, force: true }) } }
