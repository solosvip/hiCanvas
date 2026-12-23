import '../test-sandbox.mjs'
import { mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { partFolder } from './native-part.mjs'
import { startInteractionPreview } from './service.mjs'
import { runWebKitSuite } from './webkit-process.mjs'

// Selection actions with native keys and pointer, in WebKit (#622).
const root = fileURLToPath(new URL('../../', import.meta.url)), output = partFolder(join(root, '.scratch/actions-smoke'))
await mkdir(output, { recursive: true })
const run = await mkdtemp(join(output, 'run-'))
let preview
try {
  preview = await startInteractionPreview({ port: Number(process.env.HICANVAS_ACTION_PORT || 43395), dataDir: join(run, 'data'), watch: false })
  const manifest = join(run, 'manifest.json')
  await writeFile(manifest, JSON.stringify({ url: preview.url, output, result: join(output, 'result.json'), actionsOnly: true }))
  const code = await runWebKitSuite(manifest, { timeout: 120000, late: '编辑动作检查超时。' })
  if (code !== 0) throw new Error('编辑动作检查失败，见 .scratch/actions-smoke/result.json。')
  console.log(await readFile(join(output, 'result.json'), 'utf8'))
} finally { try { await preview?.close() } finally { await rm(run, { recursive: true, force: true }) } }
