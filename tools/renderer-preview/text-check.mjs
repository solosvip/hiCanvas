import '../test-sandbox.mjs'
import { spawnElectron } from '../electron-launch.mjs'
import { access, mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { constants } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startRendererPreview } from '../renderer-preview.mjs'
import { partFolder } from './native-part.mjs'

// --format: editing formats, the format bar and links instead of plain editing.
// --typing: clicks that begin editing, and presses while it lasts. --command: with
// the Command key held.
const [name, flag] = process.argv.includes('--format') ? ['text-format', 'textFormatOnly'] : process.argv.includes('--typing') ? ['typing', 'typingOnly'] : process.argv.includes('--command') ? ['command', 'commandOnly'] : ['text', 'textEditingOnly']
const root = fileURLToPath(new URL('../../', import.meta.url)), output = partFolder(join(root, `.scratch/${name}-smoke`))
const executable = process.env.HICANVAS_TEST_ELECTRON
if (!executable) throw new Error('先设置 HICANVAS_TEST_ELECTRON，复用已有 Electron，不下载运行时。')
await access(executable, constants.X_OK); await mkdir(output, { recursive: true })
const run = await mkdtemp(join(output, 'run-'))
let preview
try {
  preview = await startRendererPreview({ port: Number(process.env.HICANVAS_TEXT_PORT || 43386), watch: false })
  const manifest = join(run, 'manifest.json')
  await writeFile(manifest, JSON.stringify({ url: preview.url, profile: join(run, 'profile'), output, result: join(output, 'result.json'), [flag]: true }))
  const code = await new Promise((yes, no) => {
    const child = spawnElectron(executable, [resolve(root, 'tools/renderer-preview/electron.mjs'), manifest], { cwd: root })
    const timer = setTimeout(() => { child.kill('SIGKILL'); no(new Error('文字离屏验证超时。')) }, ['typing', 'command'].includes(name) ? 540000 : 240000)
    child.once('error', error => { clearTimeout(timer); no(error) }); child.once('exit', code => { clearTimeout(timer); yes(code) })
  })
  if (code !== 0) throw new Error(`文字离屏验证失败，见 ${join(output, 'result.json')}。`)
  console.log(await readFile(join(output, 'result.json'), 'utf8'))
} finally { try { await preview?.close() } finally { await rm(run, { recursive: true, force: true }) } }
