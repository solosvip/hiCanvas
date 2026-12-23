import '../test-sandbox.mjs'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { previewCacheDir } from './native-lane.mjs'
import { bundledPage } from '../page-bundle.mjs'
import { cursorKinds, cursorNames } from './host-cursor-steps.mjs'
import { hasChinese } from '../check-language.mjs'

// #395: the product app as `npm run dev` serves it, on a port of its own and the test
// sandbox's data. A synthetic board opens in the editor, a drag is saved by the local service
// and undo takes it back, while selecting and moving the view write nothing. The old editor
// once opened the same board to set beside it; since #587 its readings are kept instead
// (host-old-readings.json, one set per system, since words are as wide as its fonts make them:
// the Mac's and the cloud's Linux). Then the app is built as it ships: the editor in a piece of
// its own, loaded only when a board opens. The page is WebKit's, as the app ships (#618).
//
// Those readings were taken in Electron. WebKit lays the same words out a pixel or two from where
// Chromium did, and writes some values its own way ("system-ui" as BlinkMacSystemFont, 16.8px as
// 16.799999px): a look is held to the old one within 2 pixels, its values read alike. The interface's
// Chinese face leads every font list now (src/styles/fonts.css, #708); the old app had none.
const near = 2
const written = text => text.replaceAll('"', '').replaceAll('hiCanvas CJK, ', '').replaceAll('BlinkMacSystemFont', 'system-ui')
  .replace(/\d+\.\d+/g, n => String(Math.round(n * 10) / 10))
function unlike(actual, expected, at = '') {
  if (typeof actual === 'number' && typeof expected === 'number') return Math.abs(actual - expected) <= near ? [] : [`${at}：${actual}，旧版 ${expected}`]
  if (typeof actual === 'string' && typeof expected === 'string') return written(actual) === written(expected) ? [] : [`${at}：${actual}，旧版 ${expected}`]
  if (!actual || !expected || typeof actual !== 'object' || Array.isArray(actual) !== Array.isArray(expected)) {
    return [`${at}：${JSON.stringify(actual)}，旧版 ${JSON.stringify(expected)}`]
  }
  const keys = [...new Set([...Object.keys(actual), ...Object.keys(expected)])]
  return keys.flatMap(key => unlike(actual[key], expected[key], `${at}/${key}`))
}
// The cloud's Linux readings were taken in Electron, where Chinese words drew much narrower (the
// notice 216 wide); WebKit there, with the Chinese fonts Playwright installs for it, draws them as
// wide as the Mac does (306). There a box ([left, top, width, height]) is held to them only by how
// far down it is and how high, which do not follow the words' width; on the Mac by all four.
const widths = process.platform === 'darwin'
const upright = value => {
  if (Array.isArray(value) && value.length === 4 && value.every(Number.isFinite)) return widths ? value : [value[1], value[3]]
  if (Array.isArray(value)) return value.map(upright)
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, part]) => [key, upright(part)]))
  return value
}
const root = fileURLToPath(new URL('../../', import.meta.url)), base = join(root, '.scratch/host-check')
const old = JSON.parse(await readFile(new URL('./host-old-readings.json', import.meta.url), 'utf8'))[process.platform]
if (!old) throw new Error(`没有旧编辑器在 ${process.platform} 上的读数（host-old-readings.json 只有 darwin、linux）。`)
const port = Number(process.env.HICANVAS_HOST_PORT || 43464)
await mkdir(base, { recursive: true })
const output = await mkdtemp(join(base, 'run-'))
const server = await createServer({
  root, configFile: join(root, 'vite.config.js'), cacheDir: previewCacheDir(root, 'host'), logLevel: 'warn',
  server: { port, strictPort: true, hmr: false, watch: null }, plugins: [bundledPage(root)],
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
  await writeFile(manifest, JSON.stringify({ base: url, board: conversation.id, output }))
  const code = await new Promise((resolve, reject) => {
    child = spawn(process.execPath, [join(root, 'tools/renderer-preview/host-webkit.mjs'), manifest], { cwd: root, stdio: 'inherit' })
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('宿主检查超时。')) }, 180000)
    child.once('error', error => { clearTimeout(timer); reject(error) })
    child.once('close', exit => { clearTimeout(timer); resolve(exit) })
  })
  report = JSON.parse(await readFile(join(output, 'report.json'), 'utf8').catch(() => {
    throw new Error(`宿主检查的 WebKit 页面进程没写出报告就退出了（退出码 ${code}），出错信息在上面的输出里。`)
  }))
  assert.equal(code, 0, `宿主检查失败，见 ${output}：${report.error || ''}`)
  assert.deepEqual(report.errors, [])
  // The service's answers to the edit stuck in a conflict (409) and to the board deleted while open
  // (410), as WebKit notes them; no other answer fails. The 410 is there when the page read the
  // board after being told of the deletion (#711).
  const answered = [...new Set(report.failedLoads.map(text => text.match(/status of (\d+)/)?.[1] ?? text))].sort()
  assert.deepEqual(answered, report.deleted.asked ? ['409', '410'] : ['409'], report.failedLoads.join('\n'))
  // Opening the page binds the board (twice: development mounts twice); nothing else is written.
  assert.ok(report.openWrites.length && report.openWrites.every(write => write === 'POST /api/conversations/open'), report.openWrites.join())
  const { selection, beside, reopened, ...newEditor } = report.newEditor
  assert.deepEqual(newEditor, {
    shapes: 3, canvases: 1, focused: 'hicanvas-new-editor-canvas', openedSelection: '', openedCamera: { x: 0, y: 0, z: 1 },
    dragged: [250, 200], undone: [100, 100], dragWrites: ['POST /api/canvas/operations'], undoWrites: ['POST /api/canvas/undo'], viewWrites: [],
  })
  assert.deepEqual(beside.saved, ['PUT /api/selection', 'PUT /api/view-state'])
  assert.ok(beside.camera.y !== 0 && beside.camera.z === 1, JSON.stringify(beside.camera))
  assert.ok(reopened, '再打开回到上次的视角')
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
  // #410: a pasted web address's card gets the page's title, description and picture, the
  // picture saved with the board and the card grown to hold it (#204); the card goes in with the
  // paste, the picture is saved, then the details in one more write, and the upload's pass is
  // given back.
  assert.deepEqual(report.bookmark, {
    taken: true, card: { title: '合成网页', description: '合成网页的描述', image: true, favicon: '', size: [300, 320] },
    writes: ['POST /api/canvas/clipboard/paste', 'POST /api/canvas/reference', 'POST /api/canvas/reference', 'POST /api/canvas/operations',
      'POST /api/canvas/reference'],
  })
  // #398: the edit stuck in a conflict: the old app's words and buttons, 「加载最新画布」 only once
  // the backup holds what the window showed, then the latest board, which undo leaves be. Unlike
  // the old app, the 「尚未保存」 notice goes and the view stays; the notice comes first in its
  // column (the old one floated over), and after the backup the keyboard stays on its button if
  // the press gave it the keyboard.
  const ask = '画布已被其他操作更新，当前修改尚未保存。请先备份，再加载最新画布。'
  const saved = '备份已保存到下载目录。现在可以加载最新画布。'
  const conflict = (first, backup, latest, focused) => ({
    asked: { text: ask, buttons: [['备份当前修改', false], ['加载最新画布', true]], first, focused: null },
    backup: { name: true, state: 'completed', at: backup },
    backedUp: { text: saved, buttons: [['备份当前修改', false], ['加载最新画布', false]], first, focused },
    gone: null, loaded: latest, afterUndo: latest,
  })
  const { looks, notices: afterLoad, ...newConflict } = report.conflict
  // A press on a button gives it the keyboard in WebKit on Linux (and in Chromium), not on a Mac, as
  // in Safari: there the keyboard stays where it was, and the notice has nothing to hand back.
  assert.deepEqual(newConflict, conflict(true, [120, 100], [150, 300], process.platform === 'darwin' ? null : '备份当前修改'))
  // The history went with the load: undo finds nothing (it would otherwise trip on the edit the
  // conflict touched), and, as in the old app, says nothing (#415).
  assert.deepEqual(afterLoad, [])
  // The old notice's padding, border, corners and shadow; its words at the column's size, its
  // buttons as 「重试保存」 (the old ones are the system's own).
  const frame = style => style.split(' | ').slice(3).join(' | '), [oldNotice, oldShadow] = old.conflictNotice
  assert.deepEqual([frame(looks.notice[1]), looks.notice[2]], [frame(oldNotice), oldShadow])
  assert.deepEqual([looks.notice[1].split(' | ')[1], oldNotice.split(' | ')[1]], ['14px', '16px'])
  assert.deepEqual(looks.buttons.map(([, style]) => frame(style)), ['8px 12px | 2px | 6px', '8px 12px | 2px | 6px'])
  assert.deepEqual(selection.selectedShapes.map(shape => shape.id), ['shape:b', 'shape:c'])
  assert.deepEqual(selection, old.selection, '依次选中同样两个矩形，存下的描述和旧版一样，顺序也一样')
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
  // height; the width follows the machine's fonts, so it is held to the old app's on this machine (within 2 pixels; on the
  // Mac only, see `upright`).
  const { looks: requestNotice, ...requests } = report.requests
  const [waiting] = requests.waiting
  const edges = ({ box: [right, bottom, , height], ...rest }) => ({ ...rest, box: [right, bottom, height] })
  assert.deepEqual([waiting.words, waiting.live], [['等待 Agent 连接', '请求已保存在本对话。从 REX 中让 Agent 重新连接这个画板，即可继续处理。'], 'assertive'])
  assert.deepEqual(requests.working.map(edges), [
    { words: ['Agent 正在制作', '可继续编辑画板，结果会回到本对话。'], live: 'assertive', box: [1192, 736, 65], closeRight: 1192 },
  ])
  if (widths) assert.deepEqual(unlike(requests.working[0].box[2], old.requestLooks.toast[0][2], '宽'), [], '和旧版一样宽')
  assert.deepEqual(requests.failed.map(edges), [{ words: ['画板任务未完成', '合成失败原因。'], live: 'assertive', box: [1192, 736, 65], closeRight: 1192 }])
  assert.ok(requests.failed[0].box[2] < requests.working[0].box[2], '字少的窄')
  assert.deepEqual(requests.closed, [])
  // It looks as the old app's: the same places for its words and 「关闭」, type, colours and shadow. Two
  // values are meant to differ. The description's line is a whole 17px, not 16.8px, since the system's
  // WebKit drops a line height's fraction and three lines came out 2px short (#778). And the Mac's asks
  // no optimizeLegibility of the words, which there only gives the interface's Chinese face its own
  // tracking (new-editor.css, #708); Linux's reads as the old one.
  const { title, description, close } = old.requestLooks
  assert.ok(description[1].includes('| 16.8px |'), '旧版读数里提示正文的行高不是 16.8px，上面那条有意差别要重看')
  assert.ok([title[1], description[1], close[2]].every(type => type.endsWith('| optimizelegibility')),
    '旧版读数里提示的字不是 optimizelegibility，上面那条有意差别要重看')
  const untracked = type => widths ? type.replace(/optimizelegibility$/, 'auto') : type
  const oldRequestNotice = {
    ...old.requestLooks, title: [title[0], untracked(title[1])], close: [close[0], close[1], untracked(close[2])],
    description: [description[0], untracked(description[1]).replace('| 16.8px |', '| 17px |')],
  }
  assert.deepEqual(unlike(upright(requestNotice), upright(oldRequestNotice)), [], '和旧版的提示一样')
  assert.ok(report.timing.requestToast >= 3800 && report.timing.requestToast <= 4600, `提示停了 ${report.timing.requestToast} 毫秒`)
  // Someone else's change shows at once, and the board deleted elsewhere while it is open takes
  // the window to the start page, which says so (H16).
  assert.equal(report.live, 40)
  const { asked, ...deletedBoard } = report.deleted
  assert.deepEqual(deletedBoard, { home: '画板已删除', editor: 0, service: 410 }, `删除后页面读了 ${asked} 次画板`)
  // #400: pictures chosen with ⌘U, dropped and pasted land where the old app puts them, told by
  // the top left corners of the 64 by 48 pictures: one dropped is centred where it is let go, two
  // side by side; chosen and pasted ones go to the middle of the view. The chooser is the old one's.
  // A file it cannot take adds nothing, and it says so in Chinese (the old one in English; feature list).
  const { refused, picker, ...media } = report.media
  assert.deepEqual(picker, {
    accept: 'image/jpeg,image/png,image/webp,image/svg+xml,image/gif,image/apng,image/avif,video/mp4,video/webm,video/quicktime', multiple: true,
  })
  assert.deepEqual(media, {
    chosen: [[568, 376]], dropped: [[268, 576]], droppedTwo: [[836, 276], [900, 276]], pasted: [[568, 376]], refusedTaken: true, refusedAdded: 0,
  })
  assert.equal(refused, '操作失败：文件格式暂不支持，未导入。')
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
  // pictures, at each place the kind the old app showed there (the old one told by the system cursor
  // its picture falls back to, the same for resizing and turning).
  const cursors = cursorNames(report.cursors)
  assert.deepEqual(cursors, { board: 'default', inside: 'default', corner: 'resize 45', edge: 'resize 90', beyond: 'rotate 0', hand: 'grab', pen: 'cross' })
  assert.deepEqual(cursorKinds(cursors), old.cursorKinds)
  // Built as `npm run build` does, in a process of its own: the development server above has
  // already put this one in development mode, and a build here would be a development one.
  const dist = join(output, 'dist'), assets = join(dist, 'app-assets'), { NODE_ENV, ...env } = process.env
  const vite = join(root, 'node_modules/vite/bin/vite.js')
  await promisify(execFile)(process.execPath, [vite, 'build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'warn'], { cwd: root, env })
  const files = (await readdir(assets)).filter(name => /\.(js|css)$/.test(name))
  const shipped = (await Promise.all(files.map(name => readFile(join(assets, name), 'utf8')))).join('\n')
  assert.ok(shipped.includes('hc-board-home'), '正式构建里找不到起始页：查的不是这份构建')
  // The editor's own class, its records' and its channel's own header, only in its own piece, not
  // in what the start page loads; its words are no mark, the host sharing its table of them (src/text.js, #540).
  const own = name => name.startsWith('NewEditor-'), read = names => Promise.all(names.map(name => readFile(join(assets, name), 'utf8')))
  assert.equal(files.filter(name => own(name) && name.endsWith('.js')).length, 1, '正式构建里编辑器没有单独成一块')
  const piece = (await read(files.filter(own))).join('\n'), entry = (await read(files.filter(name => !own(name)))).join('\n')
  for (const mark of ['hicanvas-new-editor', 'hicanvas:actor:', 'x-hicanvas-history']) {
    assert.ok(piece.includes(mark), `编辑器那一块里没有：${mark}`)
    assert.ok(!entry.includes(mark), `编辑器的东西混进了起始页也载入的部分：${mark}`)
  }
} finally {
  if (child && child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
  await server.close()
  await rm(join(output, 'dist'), { recursive: true, force: true })
}
console.log(JSON.stringify({ output, ...report }))
