import '../test-sandbox.mjs'
import { mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startInteractionPreview } from './service.mjs'
import { runWebKitSuite } from './webkit-process.mjs'

// The selection's handles, resized and turned with real pointer and keys, saved once a drag, in
// WebKit (#728): the steps of the old Electron launcher that nothing else ran (handle-smoke.mjs).
const root = fileURLToPath(new URL('../../', import.meta.url)), output = join(root, '.scratch/handles-check')
await mkdir(output, { recursive: true })
const run = await mkdtemp(join(output, 'run-'))
let preview
try {
  preview = await startInteractionPreview({ port: Number(process.env.HICANVAS_HANDLES_PORT || 43368), dataDir: join(run, 'data'), watch: false })
  const manifest = join(run, 'manifest.json'), result = join(output, 'result.json')
  await writeFile(manifest, JSON.stringify({ url: preview.url, output, result, handlesOnly: true }))
  const code = await runWebKitSuite(manifest, { timeout: 120000, late: '手柄检查超时。' })
  if (code !== 0) throw new Error('手柄检查失败，见 .scratch/handles-check/result.json。')
  console.log(await readFile(result, 'utf8'))
} finally { try { await preview?.close() } finally { await rm(run, { recursive: true, force: true }) } }
