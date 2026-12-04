import '../test-sandbox.mjs'
import assert from 'node:assert/strict'
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { constants } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { spawnElectron } from '../electron-launch.mjs'
import { previewCacheDir } from './native-lane.mjs'

// #395: the product app as `npm run dev` serves it, on a port of its own and the test
// sandbox's data. Behind the development switch a synthetic board opens in the new editor,
// a drag is saved by the local service and undo takes it back; `?editor=old` turns the
// switch off again and the old editor opens the same board.
const root = fileURLToPath(new URL('../../', import.meta.url)), base = join(root, '.scratch/host-check')
const executable = process.env.HICANVAS_TEST_ELECTRON
if (!executable) throw new Error('先设置 HICANVAS_TEST_ELECTRON，复用现有 Electron。')
const port = Number(process.env.HICANVAS_HOST_PORT || 43464)
await access(executable, constants.X_OK)
await mkdir(base, { recursive: true })
const output = await mkdtemp(join(base, 'run-'))
const server = await createServer({
  root, configFile: join(root, 'vite.config.js'), cacheDir: previewCacheDir(root, 'host'), logLevel: 'warn',
  server: { port, strictPort: true, hmr: false, watch: null },
})
let child, report
try {
  await server.listen()
  const url = `http://127.0.0.1:${port}`
  const api = async (path, method = 'GET', body) => (await fetch(url + path, {
    method, headers: { 'x-hicanvas-client': '1', 'content-type': 'application/json' }, body: body && JSON.stringify(body),
  })).json()
  const { conversation } = await api('/api/conversations/open', 'POST', { createNew: true, title: '合成宿主检查' })
  const board = `?conversation=${conversation.id}`, { revision } = await api(`/api/canvas${board}`)
  const geo = (name, x, y) => ({ type: 'create_shape', id: `shape:${name}`, shapeType: 'geo', x, y, props: { w: 100, h: 80 } })
  const operations = [geo('a', 100, 100), geo('b', 400, 120), geo('c', 250, 400)]
  const drawn = await api(`/api/canvas/operations${board}`, 'POST', { expectedRevision: revision, operations })
  assert.ok(drawn.revision, JSON.stringify(drawn))
  const manifest = join(output, 'manifest.json')
  await writeFile(manifest, JSON.stringify({ base: url, board: conversation.id, profile: join(output, 'profile'), output }))
  const code = await new Promise((resolve, reject) => {
    child = spawnElectron(executable, [join(root, 'tools/renderer-preview/host-electron.mjs'), manifest], { cwd: root })
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('宿主检查超时。')) }, 180000)
    child.once('error', error => { clearTimeout(timer); reject(error) })
    child.once('close', exit => { clearTimeout(timer); resolve(exit) })
  })
  report = JSON.parse(await readFile(join(output, 'report.json'), 'utf8'))
  assert.equal(code, 0, `宿主检查失败，见 ${output}：${report.error || ''}`)
  assert.deepEqual(report.errors, [])
  assert.deepEqual(report.newEditor, { shapes: 3, oldEditor: 0, dragged: [250, 200], undone: [100, 100] })
  assert.deepEqual(report.oldEditor, { shapes: 3, newEditor: 0 })
} finally {
  if (child && child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
  await server.close()
  await rm(join(output, 'profile'), { recursive: true, force: true })
}
console.log(JSON.stringify({ output, ...report }))
