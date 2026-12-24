import '../test-sandbox.mjs'
import { mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startRendererPreview } from '../renderer-preview.mjs'
import { partFolder } from './native-part.mjs'
import { runWebKitSuite } from './webkit-process.mjs'

// Outlines, hints and cropping read back off the canvas, in WebKit on a Mac (#622): the system draws
// there, so its pixels are the ones the user sees in the shell (accepted on 2026-12-16, #623).
const root = fileURLToPath(new URL('../../', import.meta.url)), output = partFolder(join(root, '.scratch/outlines-smoke'))
await mkdir(output, { recursive: true })
const run = await mkdtemp(join(output, 'run-'))
let preview
try {
  preview = await startRendererPreview({ port: Number(process.env.HICANVAS_OUTLINES_PORT || 43388), watch: false })
  const manifest = join(run, 'manifest.json')
  await writeFile(manifest, JSON.stringify({ url: preview.url, output, result: join(output, 'result.json'), outlinesOnly: true }))
  const code = await runWebKitSuite(manifest, { timeout: 240000, late: '描边检查超时。' })
  if (code !== 0) throw new Error(`描边检查失败，见 ${join(output, 'result.json')}。`)
  console.log(await readFile(join(output, 'result.json'), 'utf8'))
} finally { try { await preview?.close() } finally { await rm(run, { recursive: true, force: true }) } }
