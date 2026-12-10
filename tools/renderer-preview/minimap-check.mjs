import '../test-sandbox.mjs'
import { spawnElectron } from '../electron-launch.mjs'
import { access, mkdir, mkdtemp, writeFile, readFile, rm } from 'node:fs/promises'
import { constants } from 'node:fs'
import { resolve, join } from 'node:path'
import { startRendererPreview } from '../renderer-preview.mjs'
import { runWebKitSuite } from './webkit-suite.mjs'

// Own #98 entry, never changes tools/perf shared files; all service/storage/profile paths are isolated by
// test-sandbox. The minimap's own check runs in WebKit (#622). With --performance it measures frame times
// against the Chromium numbers of #98 instead, so that stays in Electron (minimap-electron.mjs).
const root = resolve(import.meta.dirname, '../..'), output = join(root, '.scratch/minimap-check')
const performance = process.argv.includes('--performance'), executable = process.env.HICANVAS_TEST_ELECTRON
if (performance && !executable) throw new Error('请用 HICANVAS_TEST_ELECTRON 指向本机已有 Electron。')
if (performance) await access(executable, constants.X_OK)
await mkdir(output, { recursive: true })
const profile = await mkdtemp(join(output, 'runtime-'))
let preview
try {
  preview = await startRendererPreview({ port: Number(process.env.HICANVAS_MINIMAP_PORT || 43396), watch: false })
  await (await fetch(`${preview.url}/__renderer_fixture?count=5000`)).json()
  const manifest = join(profile, 'manifest.json'), result = join(output, performance ? 'performance.json' : 'smoke.json')
  const fields = { url: preview.url, profile: join(profile, 'profile'), output, result }
  await writeFile(manifest, JSON.stringify(performance ? { ...fields, performance } : { ...fields, minimapOnly: true }))
  const code = performance ? await new Promise((yes, no) => {
    const child = spawnElectron(executable, [join(root, 'tools/renderer-preview/minimap-electron.mjs'), manifest], { cwd: root })
    const timer = setTimeout(() => { child.kill('SIGKILL'); no(new Error('小地图验证超时')) }, 180000)
    child.once('error', error => { clearTimeout(timer); no(error) }); child.once('exit', code => { clearTimeout(timer); yes(code) })
  }) : await runWebKitSuite(manifest, { timeout: 180000, late: '小地图验证超时' })
  if (code !== 0) throw new Error(`小地图验证失败：${await readFile(result, 'utf8')}`)
  console.log(`小地图结果：${result}`)
} finally { await preview?.close(); await rm(profile, { recursive: true, force: true }) }
