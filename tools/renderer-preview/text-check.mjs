import '../test-sandbox.mjs'
import { spawnElectron } from '../electron-launch.mjs'
import { access, mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { constants } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startRendererPreview } from '../renderer-preview.mjs'
import { partFolder } from './native-part.mjs'
import { runWebKitSuite } from './webkit-suite.mjs'

// Words on the board. --format: editing formats, the format bar and links instead of plain editing.
// --typing: clicks that begin editing, and presses while it lasts. --command: with the Command key
// held. The Command key and typing run in WebKit (#622). Plain editing and formats stay in Electron for
// now: WebKit lays the letters out up to a pixel apart from Chromium (rich text against the browser's
// own, the format bar a pixel lower), which the user is to see first (#623). So does the last share of
// typing, until a click beside the words with the link panel open stops failing in WebKit (#650).
const kinds = { '--format': ['text-format', 'textFormatOnly'], '--typing': ['typing', 'typingOnly'], '--command': ['command', 'commandOnly'] }
const [name, flag] = Object.entries(kinds).find(([option]) => process.argv.includes(option))?.[1] ?? ['text', 'textEditingOnly']
const root = fileURLToPath(new URL('../../', import.meta.url)), output = partFolder(join(root, `.scratch/${name}-smoke`))
const timeout = ['typing', 'command'].includes(name) ? 540000 : 240000
const inWebKit = name === 'command' || name === 'typing' && process.env.HICANVAS_NATIVE_PART !== '7/7'
const executable = inWebKit ? null : process.env.HICANVAS_TEST_ELECTRON
if (!inWebKit && !executable) throw new Error('先设置 HICANVAS_TEST_ELECTRON，复用已有 Electron，不下载运行时。')
if (executable) await access(executable, constants.X_OK)
await mkdir(output, { recursive: true })
const run = await mkdtemp(join(output, 'run-'))
function inElectron(manifest) {
  return new Promise((yes, no) => {
    const child = spawnElectron(executable, [resolve(root, 'tools/renderer-preview/electron.mjs'), manifest], { cwd: root })
    const timer = setTimeout(() => { child.kill('SIGKILL'); no(new Error('文字离屏验证超时。')) }, timeout)
    child.once('error', error => { clearTimeout(timer); no(error) })
    child.once('exit', code => { clearTimeout(timer); yes(code) })
  })
}
let preview
try {
  preview = await startRendererPreview({ port: Number(process.env.HICANVAS_TEXT_PORT || 43386), watch: false })
  const manifest = join(run, 'manifest.json')
  const profile = executable && { profile: join(run, 'profile') }
  await writeFile(manifest, JSON.stringify({ url: preview.url, ...profile, output, result: join(output, 'result.json'), [flag]: true }))
  const code = executable ? await inElectron(manifest) : await runWebKitSuite(manifest, { timeout, late: '文字离屏验证超时。' })
  if (code !== 0) throw new Error(`文字离屏验证失败，见 ${join(output, 'result.json')}。`)
  console.log(await readFile(join(output, 'result.json'), 'utf8'))
} finally { try { await preview?.close() } finally { await rm(run, { recursive: true, force: true }) } }
