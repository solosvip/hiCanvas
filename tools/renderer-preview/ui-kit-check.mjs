import '../test-sandbox.mjs'
import { spawnElectron } from '../electron-launch.mjs'
import { access, mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { constants } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startRendererPreview } from '../renderer-preview.mjs'

// The interface's parts (ui/kit) on their preview page, against the readings of the old
// interface in tools/ui-preview/legacy-readings.json (#437).
const root = fileURLToPath(new URL('../../', import.meta.url)), output = join(root, '.scratch/ui-kit-smoke')
const executable = process.env.HICANVAS_TEST_ELECTRON
if (!executable) throw new Error('先设置 HICANVAS_TEST_ELECTRON，复用已有 Electron。')
await access(executable, constants.X_OK); await mkdir(output, { recursive: true })
const run = await mkdtemp(join(output, 'run-')), report = join(output, 'result.json')
let preview
try {
  preview = await startRendererPreview({ port: Number(process.env.HICANVAS_UI_KIT_PORT || 43404), watch: false })
  const manifest = join(run, 'manifest.json')
  await writeFile(manifest, JSON.stringify({ url: preview.url, profile: join(run, 'profile'), result: report }))
  const code = await new Promise((yes, no) => {
    const child = spawnElectron(executable, [resolve(root, 'tools/renderer-preview/ui-kit-electron.mjs'), manifest], { cwd: root })
    const timer = setTimeout(() => { child.kill('SIGKILL'); no(new Error('界面零件离屏验证超时。')) }, 180000)
    child.once('error', error => { clearTimeout(timer); no(error) }); child.once('exit', code => { clearTimeout(timer); yes(code) })
  })
  const result = await readFile(report, 'utf8').then(text => JSON.parse(text)).catch(() => ({ error: `Electron 退出码 ${code}，没有写出结果。` }))
  const differ = Object.entries(result.themes ?? {}).flatMap(([theme, { differences }]) =>
    differences.map(d => `${theme}${d.path}: ${JSON.stringify(d.actual)} ≠ 旧版 ${JSON.stringify(d.expected)}`))
  const problems = [result.error, ...(result.refused ?? []), ...differ].filter(Boolean)
  if (code !== 0) throw new Error(`界面零件和旧版不一致，见 .scratch/ui-kit-smoke/result.json：\n${problems.join('\n')}`)
  console.log(`界面零件和旧版一致：浅色、深色各 ${Object.keys(result.themes.light.actual).length} 组读数。`)
} finally { try { await preview?.close() } finally { await rm(run, { recursive: true, force: true }) } }
