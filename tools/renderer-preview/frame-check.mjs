import '../test-sandbox.mjs'
import { mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startInteractionPreview } from './service.mjs'
import { partFolder } from './native-part.mjs'
import { runWebKitSuite } from './webkit-process.mjs'

// Frames entered, snapped and resized with native input, in WebKit (#622). Stopped while the
// preview starts, it says so and still cleans up; while the page runs, runWebKitSuite stops it.
const root = fileURLToPath(new URL('../../', import.meta.url)), output = partFolder(join(root, '.scratch/frame-smoke'))
await mkdir(output, { recursive: true })
const run = await mkdtemp(join(output, 'run-'))
let preview, interrupted = false
const interrupt = () => { interrupted = true }
process.on('SIGINT', interrupt); process.on('SIGTERM', interrupt)
try {
  preview = await startInteractionPreview({ port: Number(process.env.HICANVAS_FRAME_PORT || 43396), dataDir: join(run, 'data'), watch: false })
  if (interrupted) throw new Error('画框检查已中断。')
  const manifest = join(run, 'manifest.json')
  await writeFile(manifest, JSON.stringify({ url: preview.url, output, result: join(output, 'result.json'), framesOnly: true }))
  const code = await runWebKitSuite(manifest, { timeout: 180000, late: '画框检查超时。' })
  if (code !== 0) throw new Error('画框检查失败，见 .scratch/frame-smoke/result.json。')
  console.log(await readFile(join(output, 'result.json'), 'utf8'))
} finally {
  try { await preview?.close() } finally {
    await rm(run, { recursive: true, force: true })
    process.off('SIGINT', interrupt); process.off('SIGTERM', interrupt)
    if (interrupted) process.exitCode = 130
  }
}
