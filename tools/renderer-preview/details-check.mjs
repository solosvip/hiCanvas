import '../test-sandbox.mjs'
import { mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startRendererPreview } from '../renderer-preview.mjs'
import { partFolder } from './native-part.mjs'
import { runWebKitSuite } from './webkit-process.mjs'

// The board's details (lines, words, cards, placeholders) and real exports of them read back as
// pixels, in WebKit on a Mac (#622): the system draws there, as it does in the shell (#623).
const root = fileURLToPath(new URL('../../', import.meta.url)), output = partFolder(join(root, '.scratch/details-smoke'))
await mkdir(output, { recursive: true })
const run = await mkdtemp(join(output, 'run-'))
let preview
try {
  preview = await startRendererPreview({ port: Number(process.env.HICANVAS_DETAILS_PORT || 43386), watch: false })
  const manifest = join(run, 'manifest.json')
  await writeFile(manifest, JSON.stringify({ url: preview.url, output, result: join(output, 'result.json'), detailsOnly: true }))
  // The real exports and their reading back take WebKit a little over four minutes.
  const code = await runWebKitSuite(manifest, { timeout: 480000, late: '画面细节检查超时。' })
  if (code !== 0) throw new Error('画面细节检查失败，见 .scratch/details-smoke/result.json。')
  console.log(await readFile(join(output, 'result.json'), 'utf8'))
} finally { try { await preview?.close() } finally { await rm(run, { recursive: true, force: true }) } }
