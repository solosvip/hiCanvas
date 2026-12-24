import '../test-sandbox.mjs'
import { mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startRendererPreview } from '../renderer-preview.mjs'
import { partFolder } from './native-part.mjs'
import { runWebKitSuite } from './webkit-process.mjs'

// What a click, a drag and keys select, and which keys the board leaves to forms and input methods, in WebKit (#622).
const root = fileURLToPath(new URL('../../', import.meta.url)), output = partFolder(join(root, '.scratch/selection-semantics'))
await mkdir(output, { recursive: true })
const run = await mkdtemp(join(output, 'run-'))
let preview
try {
  preview = await startRendererPreview({ port: Number(process.env.HICANVAS_SELECTION_PORT || 43388), watch: false })
  const manifest = join(run, 'manifest.json')
  await writeFile(manifest, JSON.stringify({ url: preview.url, output, result: join(output, 'result.json'), selectionSemanticsOnly: true }))
  const code = await runWebKitSuite(manifest, { timeout: 240000, late: '选择规则检查超时。' })
  if (code !== 0) throw new Error(`选择规则检查失败，见 ${join(output, 'result.json')}。`)
  console.log(await readFile(join(output, 'result.json'), 'utf8'))
} finally { try { await preview?.close() } finally { await rm(run, { recursive: true, force: true }) } }
