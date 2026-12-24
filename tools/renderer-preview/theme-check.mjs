import '../test-sandbox.mjs'
import { mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startRendererPreview } from '../renderer-preview.mjs'
import { partFolder } from './native-part.mjs'
import { runWebKitSuite } from './webkit-process.mjs'

// Light and dark, chosen and following the computer, read from the page's pixels and real exports, in WebKit (#622).
const root = fileURLToPath(new URL('../../', import.meta.url)), output = partFolder(join(root, '.scratch/theme-smoke'))
await mkdir(output, { recursive: true })
const run = await mkdtemp(join(output, 'run-'))
let preview
try {
  preview = await startRendererPreview({ port: Number(process.env.HICANVAS_THEME_PORT || 43386), watch: false })
  const manifest = join(run, 'manifest.json')
  await writeFile(manifest, JSON.stringify({ url: preview.url, output, result: join(output, 'result.json'), themeOnly: true }))
  const code = await runWebKitSuite(manifest, { timeout: 120000, late: '深浅画面检查超时。' })
  if (code !== 0) throw new Error(`深浅画面检查失败，见 ${join(output, 'result.json')}。`)
  console.log(await readFile(join(output, 'result.json'), 'utf8'))
} finally { try { await preview?.close() } finally { await rm(run, { recursive: true, force: true }) } }
