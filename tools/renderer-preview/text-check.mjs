import '../test-sandbox.mjs'
import { mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startRendererPreview } from '../renderer-preview.mjs'
import { partFolder } from './native-part.mjs'
import { runWebKitSuite } from './webkit-process.mjs'

// Words on the board, in WebKit (#622). --format: editing formats, the format bar and links instead
// of plain editing. --typing: clicks that begin editing, and presses while it lasts. --command: with
// the Command key held.
const kinds = { '--format': ['text-format', 'textFormatOnly'], '--typing': ['typing', 'typingOnly'], '--command': ['command', 'commandOnly'] }
const [name, flag] = Object.entries(kinds).find(([option]) => process.argv.includes(option))?.[1] ?? ['text', 'textEditingOnly']
const root = fileURLToPath(new URL('../../', import.meta.url)), output = partFolder(join(root, `.scratch/${name}-smoke`))
const timeout = ['typing', 'command'].includes(name) ? 540000 : 240000
await mkdir(output, { recursive: true })
const run = await mkdtemp(join(output, 'run-'))
let preview
try {
  preview = await startRendererPreview({ port: Number(process.env.HICANVAS_TEXT_PORT || 43386), watch: false })
  const manifest = join(run, 'manifest.json')
  await writeFile(manifest, JSON.stringify({ url: preview.url, output, result: join(output, 'result.json'), [flag]: true }))
  const code = await runWebKitSuite(manifest, { timeout, late: '文字离屏验证超时。' })
  if (code !== 0) throw new Error(`文字离屏验证失败，见 ${join(output, 'result.json')}。`)
  console.log(await readFile(join(output, 'result.json'), 'utf8'))
} finally { try { await preview?.close() } finally { await rm(run, { recursive: true, force: true }) } }
