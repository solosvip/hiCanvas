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
import { cursorKinds, cursorNames, oldCursorKinds } from './host-cursor-steps.mjs'
import { hasChinese } from '../check-language.mjs'

// #395: the product app as `npm run dev` serves it, on a port of its own and the test
// sandbox's data. Behind the development switch a synthetic board opens in the new editor,
// a drag is saved by the local service and undo takes it back, while selecting and moving
// the view write nothing; `?editor=old` turns the switch off again and the old editor opens
// the same board. Then the app is built as it ships: since the trial (#584) the new editor is in it, in a piece
// of its own loaded only when it opens, so the old one opens as it did before.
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
    child.once('close', exit => {
      clearTimeout(timer)
      if (child.loadError) reject(new Error(`宿主检查的 Electron 载入脚本出错：\n${child.loadError}`))
      else resolve(exit)
    })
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
  const { selection: oldSelection, camera, placed, left, unsaved: oldUnsaved, conflict: oldConflict, requestLooks, media: oldMedia, cursors: oldCursors,
    ...oldEditor } = report.oldEditor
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
  // #548: 语言 in the main menu, its two rows each in its own words, English and back while the edit
  // is held: the words change, the board, the view, the canvas and the held edit (saved below) stay.
  const { english: { notices: englishNotices, ...english }, ...language } = report.language
  assert.deepEqual({ ...language, english }, {
    labels: ['语言', 'Language'], rows: [[['简体中文', 'true', 'zh-CN'], ['English', 'false', 'en']], [['简体中文', 'false', 'zh-CN'], ['English', 'true', 'en']]],
    english: { lang: 'en', same: true }, back: { lang: 'zh-CN', notices: true, same: true }, canvas: true, written: [],
  })
  assert.equal(englishNotices[0], 'Not saved yet: board changes. Keep this page open, check the local service and try again.Retry Saving')
  assert.ok(englishNotices.length === 2 && !englishNotices.some(hasChinese), englishNotices.join(' / '))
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
  // #398: the edit stuck in a conflict, in both: the old app's words and buttons, 「加载最新画布」
  // only once the backup holds what the window showed, then the latest board, which undo leaves
  // be. The old app then keeps its 「尚未保存」 notice and puts its view back at the origin; the
  // new one does neither, and its notice comes first in its column (the old one floats over).
  // After the backup the keyboard stays on its button (the old one drops it).
  const ask = '画布已被其他操作更新，当前修改尚未保存。请先备份，再加载最新画布。'
  const saved = '备份已保存到下载目录。现在可以加载最新画布。'
  const conflict = (first, backup, latest, focused) => ({
    asked: { text: ask, buttons: [['备份当前修改', false], ['加载最新画布', true]], first, focused: null },
    backup: { name: true, state: 'completed', at: backup },
    backedUp: { text: saved, buttons: [['备份当前修改', false], ['加载最新画布', false]], first, focused },
    gone: null, loaded: latest, afterUndo: latest,
  })
  const { looks, notices: afterLoad, ...newConflict } = report.conflict
  assert.deepEqual(newConflict, conflict(true, [120, 100], [150, 300], '备份当前修改'))
  // The history went with the load: undo finds nothing (it would otherwise trip on the edit the
  // conflict touched), and, as in the old app, says nothing (#415).
  assert.deepEqual(afterLoad, [])
  const { looks: oldLooks, notices: oldAfterLoad, logged: oldLogged, view: oldView, ...oldRest } = oldConflict
  assert.deepEqual(oldRest, conflict(false, [350, 400], [300, 500], null))
  assert.deepEqual([oldAfterLoad, oldView], [[notice], { x: 0, y: 0, z: 1 }])
  assert.deepEqual(oldLogged, ['TypeError: Failed to fetch', 'Error: 画板已被其他操作更新。请读取最新版本后合并修改。'])
  // The old notice's padding, border, corners and shadow; its words at the column's size, its
  // buttons as 「重试保存」 (the old ones are the system's own).
  const frame = style => style.split(' | ').slice(3).join(' | ')
  assert.deepEqual([frame(looks.notice[1]), looks.notice[2]], [frame(oldLooks.notice[1]), oldLooks.notice[2]])
  assert.deepEqual([looks.notice[1].split(' | ')[1], oldLooks.notice[1].split(' | ')[1]], ['14px', '16px'])
  assert.deepEqual(looks.buttons.map(([, style]) => frame(style)), ['8px 12px | 2px | 6px', '8px 12px | 2px | 6px'])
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
  // #399: what became of the board's requests to the Agent, where the old app shows it (right edge
  // 8 from the window's, bottom 64 from its bottom) and in its words. One not kept open goes 4 s
  // after it is shown; a failure stays until 「关闭」, which keeps to the right edge however short
  // the words. The list is read out at once whenever a notice comes or changes. The waiting one is
  // still sliding in when first seen, so only its words count. Boxes are right, bottom, width and
  // height; the width follows the machine's fonts, so it is held to the old app's on this machine.
  const { looks: requestNotice, ...requests } = report.requests
  const [waiting] = requests.waiting
  const edges = ({ box: [right, bottom, , height], ...rest }) => ({ ...rest, box: [right, bottom, height] })
  assert.deepEqual([waiting.words, waiting.live], [['等待 Agent 连接', '请求已保存在本对话。从 REX 中让 Agent 重新连接这个画板，即可继续处理。'], 'assertive'])
  assert.deepEqual(requests.working.map(edges), [
    { words: ['Agent 正在制作', '可继续编辑画板，结果会回到本对话。'], live: 'assertive', box: [1192, 736, 65], closeRight: 1192 },
  ])
  assert.equal(requests.working[0].box[2], requestLooks.toast[0][2], '和旧版一样宽')
  assert.deepEqual(requests.failed.map(edges), [{ words: ['画板任务未完成', '合成失败原因。'], live: 'assertive', box: [1192, 736, 65], closeRight: 1192 }])
  assert.ok(requests.failed[0].box[2] < requests.working[0].box[2], '字少的窄')
  assert.deepEqual(requests.closed, [])
  // It looks as the old app's: the same places for its words and 「关闭」, type, colours and shadow.
  assert.deepEqual(requestNotice, requestLooks)
  assert.ok(report.timing.requestToast >= 3800 && report.timing.requestToast <= 4600, `提示停了 ${report.timing.requestToast} 毫秒`)
  // Someone else's change shows at once, and the board deleted elsewhere while it is open takes
  // the window to the start page, which says so (H16).
  assert.equal(report.live, 40)
  assert.deepEqual(report.deleted, { home: '画板已删除', editor: 0 })
  // #400: pictures chosen with ⌘U, dropped and pasted land where the old app puts them, told by
  // the top left corners of the 64 by 48 pictures: one dropped is centred where it is let go, two
  // side by side; chosen and pasted ones go to the middle of the view. The chooser is the old one's.
  // A file neither can take adds nothing; this one says so in Chinese (feature list).
  const { refused, ...media } = report.media, { refused: oldRefused, ...oldPictures } = oldMedia
  assert.deepEqual(media, oldPictures)
  assert.deepEqual([media.dropped, media.droppedTwo, media.chosen, media.pasted], [[[268, 576]], [[836, 276], [900, 276]], [[568, 376]], [[568, 376]]])
  assert.deepEqual([media.refusedTaken, media.refusedAdded, refused, oldRefused], [true, 0, '操作失败：文件格式暂不支持，未导入。', 'File type is not allowed'])
  // A middle press in the corner leaves the words with the keys (a letter typed goes in); a right press on them ends the
  // writing, the words kept, and it stays selected; on a Mac, Control with the main button selects
  // what is under it and drags nothing.
  assert.deepEqual(report.presses, {
    middleEditing: true, pressedOn: 'text-editing', editing: false, words: 'Hix', selected: ['shape:c'],
    ...process.platform === 'darwin' && { controlSelected: ['shape:b'], controlDragged: false },
  })
  // ⇧F in the product app (#465): the rectangle becomes one PNG saved with the board, chosen.
  assert.deepEqual(report.flattened, { made: 1, picture: true, selected: true })
  // #519: the board shows the cursor the editing layer says, as the renderer draws it: its own
  // pictures, at each place the kind the old app shows there (the old one told by the system cursor
  // its picture falls back to, the same for resizing and turning).
  const cursors = cursorNames(report.cursors)
  assert.deepEqual(cursors, { board: 'default', inside: 'default', corner: 'resize 45', edge: 'resize 90', beyond: 'rotate 0', hand: 'grab', pen: 'cross' })
  assert.deepEqual(cursorKinds(cursors), oldCursorKinds(oldCursors))
  // Built as `npm run build` does, in a process of its own: the development server above has
  // already put this one in development mode, and a build here would keep the switch.
  const dist = join(output, 'dist'), assets = join(dist, 'app-assets'), { NODE_ENV, ...env } = process.env
  const vite = join(root, 'node_modules/vite/bin/vite.js')
  await promisify(execFile)(process.execPath, [vite, 'build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'warn'], { cwd: root, env })
  const files = (await readdir(assets)).filter(name => /\.(js|css)$/.test(name))
  const shipped = (await Promise.all(files.map(name => readFile(join(assets, name), 'utf8')))).join('\n')
  assert.ok(shipped.includes('cowart-status'), '正式构建里找不到旧界面：查的不是这份构建')
  // The new editor's own class, its records' and its channel's own header, only in its own piece; its words are no
  // mark, the old app sharing the host's table of them (src/text.js, #540).
  const own = name => name.startsWith('NewEditor-'), read = names => Promise.all(names.map(name => readFile(join(assets, name), 'utf8')))
  assert.equal(files.filter(name => own(name) && name.endsWith('.js')).length, 1, '正式构建里新编辑器没有单独成一块')
  const piece = (await read(files.filter(own))).join('\n'), entry = (await read(files.filter(name => !own(name)))).join('\n')
  for (const mark of ['hicanvas-new-editor', 'hicanvas:actor:', 'x-hicanvas-history']) {
    assert.ok(piece.includes(mark), `新编辑器那一块里没有：${mark}`)
    assert.ok(!entry.includes(mark), `新编辑器的东西混进了旧版也载入的部分：${mark}`)
  }
} finally {
  if (child && child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
  await server.close()
  await Promise.all(['profile', 'dist'].map(name => rm(join(output, name), { recursive: true, force: true })))
}
console.log(JSON.stringify({ output, ...report }))
