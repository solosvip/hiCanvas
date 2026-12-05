import '../test-sandbox.mjs'
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { constants } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { spawnElectron } from '../electron-launch.mjs'
import { previewCacheDir } from './native-lane.mjs'

// The new editor's bottom toolbar (#438) in the product app, as `npm run dev` serves it on the
// test sandbox's data, a blank synthetic board for each theme, against the readings of the old
// toolbar in tools/ui-preview/toolbar-readings.json.
const root = fileURLToPath(new URL('../../', import.meta.url)), output = join(root, '.scratch/toolbar-check')
const executable = process.env.HICANVAS_TEST_ELECTRON
if (!executable) throw new Error('先设置 HICANVAS_TEST_ELECTRON，复用已有 Electron。')
await access(executable, constants.X_OK); await mkdir(output, { recursive: true })
const run = await mkdtemp(join(output, 'run-')), report = join(output, 'result.json')
const server = await createServer({
  root, configFile: join(root, 'vite.config.js'), cacheDir: previewCacheDir(root, 'toolbar'), logLevel: 'warn',
  server: { port: Number(process.env.HICANVAS_TOOLBAR_PORT || 43405), strictPort: true, hmr: false, watch: null },
})
try {
  await server.listen()
  const base = `http://127.0.0.1:${server.config.server.port}`
  const open = async title => (await (await fetch(`${base}/api/conversations/open`, {
    method: 'POST', headers: { 'x-hicanvas-client': '1', 'content-type': 'application/json' }, body: JSON.stringify({ createNew: true, title }),
  })).json()).conversation.id
  const boards = { light: await open('工具栏检查（浅色）'), dark: await open('工具栏检查（深色）') }
  const manifest = join(run, 'manifest.json')
  await writeFile(manifest, JSON.stringify({ base, boards, profile: join(run, 'profile'), result: report }))
  const code = await new Promise((yes, no) => {
    const child = spawnElectron(executable, [resolve(root, 'tools/renderer-preview/toolbar-electron.mjs'), manifest], { cwd: root })
    const timer = setTimeout(() => { child.kill('SIGKILL'); no(new Error('工具栏离屏验证超时。')) }, 240000)
    child.once('error', error => { clearTimeout(timer); no(error) }); child.once('exit', code => { clearTimeout(timer); yes(code) })
  })
  const result = await readFile(report, 'utf8').then(text => JSON.parse(text)).catch(() => ({ error: `Electron 退出码 ${code}，没有写出结果。` }))
  const differ = Object.entries(result.themes ?? {}).flatMap(([theme, { differences }]) =>
    differences.map(d => `${theme}${d.path}: ${JSON.stringify(d.actual)} ≠ 旧版 ${JSON.stringify(d.expected)}`))
  const problems = [result.error, ...(result.refused ?? []), ...differ].filter(Boolean)
  if (code !== 0) throw new Error(`工具栏和旧版不一致，见 .scratch/toolbar-check/result.json：\n${problems.join('\n')}`)
  console.log('工具栏和旧版一致：浅色、深色各走一遍同样的步骤，读数全部相等。')
} finally { try { await server.close() } finally { await rm(run, { recursive: true, force: true }) } }
