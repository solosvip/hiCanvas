import '../test-sandbox.mjs'
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { constants } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { spawnElectron } from '../electron-launch.mjs'
import { previewCacheDir } from './native-lane.mjs'

// The new editor's navigation at the bottom left and its 返回内容 (#442) in the product app, as
// `npm run dev` serves it on the test sandbox's data, against the readings of the old ones in
// tools/ui-preview/navigation-readings.json. Each theme's synthetic board holds the three shapes
// the old one was read on, written through the same operations route with its revision.
const root = fileURLToPath(new URL('../../', import.meta.url)), output = join(root, '.scratch/navigation-check')
const executable = process.env.HICANVAS_TEST_ELECTRON
if (!executable) throw new Error('先设置 HICANVAS_TEST_ELECTRON，复用已有 Electron。')
await access(executable, constants.X_OK); await mkdir(output, { recursive: true })
const run = await mkdtemp(join(output, 'run-')), report = join(output, 'result.json')
const server = await createServer({
  root, configFile: join(root, 'vite.config.js'), cacheDir: previewCacheDir(root, 'navigation'), logLevel: 'warn',
  server: { port: Number(process.env.HICANVAS_NAVIGATION_PORT || 43406), strictPort: true, hmr: false, watch: null },
})
const geo = (name, x, y, props = {}) => ({ type: 'create_shape', id: `shape:${name}`, shapeType: 'geo', x, y, props: { w: 160, h: 110, ...props } })
const shapes = [geo('a', 260, 220), geo('b', 520, 240, { color: 'blue', fill: 'solid' }), geo('c', 380, 430, { geo: 'ellipse' })]
try {
  await server.listen()
  const base = `http://127.0.0.1:${server.config.server.port}`
  const api = async (path, method = 'GET', body) => {
    const response = await fetch(`${base}${path}`, {
      method, headers: { 'x-hicanvas-client': '1', 'content-type': 'application/json' }, body: body && JSON.stringify(body),
    })
    const answer = await response.json()
    if (!response.ok) throw new Error(`${path}：${JSON.stringify(answer)}`)
    return answer
  }
  async function board(title) {
    const id = (await api('/api/conversations/open', 'POST', { createNew: true, title })).conversation.id
    const { revision } = await api(`/api/canvas?conversation=${id}`)
    await api(`/api/canvas/operations?conversation=${id}`, 'POST', { expectedRevision: revision, operations: shapes })
    return id
  }
  const boards = { light: await board('导航检查（浅色）'), dark: await board('导航检查（深色）') }
  const manifest = join(run, 'manifest.json')
  await writeFile(manifest, JSON.stringify({ base, boards, profile: join(run, 'profile'), result: report }))
  const code = await new Promise((yes, no) => {
    const child = spawnElectron(executable, [resolve(root, 'tools/renderer-preview/navigation-electron.mjs'), manifest], { cwd: root })
    const timer = setTimeout(() => { child.kill('SIGKILL'); no(new Error('导航离屏验证超时。')) }, 240000)
    child.once('error', error => { clearTimeout(timer); no(error) }); child.once('exit', code => { clearTimeout(timer); yes(code) })
  })
  const result = await readFile(report, 'utf8').then(text => JSON.parse(text)).catch(() => ({ error: `Electron 退出码 ${code}，没有写出结果。` }))
  const differ = Object.entries(result.themes ?? {}).flatMap(([theme, { differences }]) =>
    differences.map(d => `${theme}${d.path}: ${JSON.stringify(d.actual)} ≠ 旧版 ${JSON.stringify(d.expected)}`))
  const problems = [result.error, ...(result.refused ?? []), ...differ].filter(Boolean)
  if (code !== 0) throw new Error(`导航和旧版不一致，见 .scratch/navigation-check/result.json：\n${problems.join('\n')}`)
  console.log('导航和旧版一致：浅色、深色各走一遍同样的步骤，读数全部相等（缩放菜单的字按自己的写法，宽度不比）。')
} finally { try { await server.close() } finally { await rm(run, { recursive: true, force: true }) } }
