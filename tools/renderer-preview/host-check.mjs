import '../test-sandbox.mjs'
import assert from 'node:assert/strict'
import { access, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { constants } from 'node:fs'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { spawnElectron } from '../electron-launch.mjs'
import { previewCacheDir } from './native-lane.mjs'

// #395: the product app as `npm run dev` serves it, on a port of its own and the test
// sandbox's data. Behind the development switch a synthetic board opens in the new editor,
// a drag is saved by the local service and undo takes it back, while selecting and moving
// the view write nothing; `?editor=old` turns the switch off again and the old editor opens
// the same board. Then the app is built as it ships: nothing of the new editor is in it.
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
  // Opening the page binds the board (twice: development mounts twice); nothing else is written.
  assert.ok(report.openWrites.length && report.openWrites.every(write => write === 'POST /api/conversations/open'), report.openWrites.join())
  const { selection, beside, reopened, ...newEditor } = report.newEditor
  assert.deepEqual(newEditor, {
    shapes: 3, canvases: 1, focused: 'hicanvas-new-editor-canvas', oldEditor: 0, openedSelection: '', openedCamera: { x: 0, y: 0, z: 1 },
    dragged: [250, 200], undone: [100, 100], dragWrites: ['POST /api/canvas/operations'], undoWrites: ['POST /api/canvas/undo'], viewWrites: [],
  })
  assert.deepEqual(beside.saved, ['PUT /api/selection', 'PUT /api/view-state'])
  assert.ok(beside.camera.y !== 0 && beside.camera.z === 1, JSON.stringify(beside.camera))
  assert.ok(reopened, '再打开回到上次的视角')
  const { selection: oldSelection, camera, placed, left, unsaved: oldUnsaved, ...oldEditor } = report.oldEditor
  assert.deepEqual(oldEditor, { shapes: 3, newEditor: 0 })
  // #397: while the service does not answer, the old app's notice (the same in both), tried again
  // by itself, waiting longer each time (the old one every 500 ms), a failed undo's error line
  // stacked under it; leaving held back, saying why (the old one passes on the save's own
  // error); then saved by itself.
  const notice = '画板修改尚未保存。请保持页面打开，检查本机服务后重试。重试保存'
  assert.deepEqual(report.unsaved, {
    notices: [notice], slower: [true, true], withError: [false, true], stacked: true,
    leave: '画板修改尚未保存：本机服务没有回应，改动先留在窗口里。', held: [100, 100], saved: [150, 100],
    after: [true], leaveAfter: '放行',
  })
  assert.deepEqual(oldUnsaved, {
    notices: [notice], leave: 'Failed to fetch', saved: [300, 400], after: [], logged: ['TypeError: Failed to fetch'],
  })
  // #410: a pasted web address's card gets the page's title, description and picture, the
  // picture saved with the board and the card grown to hold it (#204); the card goes in with the
  // paste, the picture is saved, then the details in one more write, and the upload's pass is
  // given back.
  assert.deepEqual(report.bookmark, {
    taken: true, card: { title: '合成网页', description: '合成网页的描述', image: true, favicon: '', size: [300, 320] },
    writes: ['POST /api/canvas/clipboard/paste', 'POST /api/canvas/reference', 'POST /api/canvas/reference', 'POST /api/canvas/operations',
      'POST /api/canvas/reference'],
  })
  assert.deepEqual(placed, left, '旧编辑器打开在新编辑器留下的视角')
  assert.deepEqual(camera, beside.camera, '旧编辑器照原样存下这个视角')
  assert.deepEqual(selection.selectedShapes.map(shape => shape.id), ['shape:b', 'shape:c'])
  assert.deepEqual(selection, oldSelection, '依次选中同样两个矩形，新旧存下的描述一样，顺序也一样')
  // #404: copying writes the board's own and plain text to the clipboard; pasting it saves a copy through the paste route;
  // cutting the copy takes it away; plain text from another app becomes a text.
  assert.deepEqual(report.clipboard, {
    copyTaken: true, copied: ['text/html', 'text/plain'], pasteTaken: true, shapes: 4,
    writes: ['POST /api/canvas/clipboard/copy', 'POST /api/canvas/clipboard/paste'],
    cutTaken: true, afterCut: 3, cutWrites: ['POST /api/canvas/clipboard/copy', 'POST /api/canvas/operations'],
    textTaken: true, text: ['text'], textWrites: ['POST /api/canvas/clipboard/paste'],
  })
  // Built as `npm run build` does, in a process of its own: the development server above has
  // already put this one in development mode, and a build here would keep the switch.
  const dist = join(output, 'dist'), assets = join(dist, 'app-assets'), { NODE_ENV, ...env } = process.env
  const vite = join(root, 'node_modules/vite/bin/vite.js')
  await promisify(execFile)(process.execPath, [vite, 'build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'warn'], { cwd: root, env })
  const files = (await readdir(assets)).filter(name => /\.(js|css)$/.test(name))
  const shipped = (await Promise.all(files.map(name => readFile(join(assets, name), 'utf8')))).join('\n')
  assert.ok(shipped.includes('cowart-status'), '正式构建里找不到旧界面：查的不是这份构建')
  for (const mark of ['hicanvas-new-editor', 'hicanvas:editor', 'hicanvas:actor:', '改动先留在窗口里']) {
    assert.ok(!shipped.includes(mark), `正式构建里有新编辑器：${mark}`)
  }
} finally {
  if (child && child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
  await server.close()
  await Promise.all(['profile', 'dist'].map(name => rm(join(output, name), { recursive: true, force: true })))
}
console.log(JSON.stringify({ output, ...report }))
