import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createMediaUpload } from '../src/new-editor/media-upload.js'
import { createCanvasSnapshot } from '../model/index.js'
import { createEditorSession } from '../engine/index.js'
import { memoryTransport } from './renderer-preview/transport.js'
import { rasterFiles, animatedImage } from './renderer-preview/image-fixtures.js'
import { decodeImageUpload } from '../server/image-upload.mjs'
import { decodeVideoUpload } from '../server/video-upload.mjs'
import { decodeSvgUpload } from '../server/svg-sanitize.mjs'
import { svgFiles, svg } from './renderer-preview/svg-fixtures.js'
import { createWindowClipboard } from '../src/new-editor/clipboard.js'
import { createCanvasInteraction } from '../engine/index.js'
import { setImmediate as turn } from 'node:timers/promises'

class Reader {
  readAsDataURL(file) { void file.arrayBuffer().then(data => { this.result = `data:${file.type};base64,${Buffer.from(data).toString('base64')}`; this.onload() }) }
  abort() { this.onabort?.() }
}
async function setup(t, mode = '') {
  const reader = Object.getOwnPropertyDescriptor(globalThis, 'FileReader')
  Object.defineProperty(globalThis, 'FileReader', { value: Reader, configurable: true })
  t.after(() => { if (reader) Object.defineProperty(globalThis, 'FileReader', reader); else delete globalThis.FileReader })
  const saved = new Map(), errors = [], requests = [], decodedSources = [], snapshot = createCanvasSnapshot()
  let count = 0, state = { selectedIds: [], camera: { x: 0, y: 0, z: 1 } }, release
  const transport = memoryTransport(snapshot), commit = transport.commit
  let saveNow
  const saving = new Promise(resolve => { saveNow = resolve })
  if (mode === 'slow-save') transport.commit = async request => { await saving; return commit(request) }
  const session = await createEditorSession({ transport, actor: 'image-host' })
  const interaction = { state: { get: () => state } }
  const gate = new Promise(resolve => { release = resolve })
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const args = JSON.parse(options.body)
    if (args.purpose === 'file-import-begin') return Response.json({ importToken: 'synthetic-attempt' })
    if (args.purpose === 'file-import-abort') { saved.clear(); return Response.json({ remaining: 0 }) }
    requests.push(args)
    if (mode === 'wait') await gate
    if (mode === '503' && ++count === 2) return Response.json({ error: '合成上传失败' }, { status: 503 })
    const image = args.dataUrl.startsWith('data:image/svg+xml;') ? decodeSvgUpload(args.dataUrl) : args.purpose === 'file-import' ? decodeImageUpload(args.dataUrl) : decodeVideoUpload(args.dataUrl), src = `/c/synthetic/assets/${saved.size}.${image.extension}`
    if (args.purpose === 'file-import-prepare') return Response.json({ dataUrl: `data:image/svg+xml;base64,${image.bytes.toString('base64')}`, mimeType: image.mimeType, warnings: image.warnings })
    saved.set(src, image)
    return Response.json({ src, mimeType: image.mimeType, isAnimated: image.isAnimated, warnings: image.warnings })
  })
  const doc = { createElement: tag => ({ videoWidth: 320, videoHeight: 180, load() {},
    set src(value) { if (tag === 'video') { queueMicrotask(() => this.onloadedmetadata?.()); return }; decodedSources.push(value); const item = value.startsWith('data:image/svg+xml;') ? { w: 320, h: 180 } : value.startsWith('data:') ? decodeImageUpload(value) : saved.get(value); this.naturalWidth = item.w; this.naturalHeight = item.h; queueMicrotask(() => mode === 'decode-fail' ? this.onerror?.() : this.onload?.()) }, removeAttribute() {},
  }) }
  const pageId = Object.values(snapshot.store).find(r => r.typeName === 'page').id, busy = []
  const upload = createMediaUpload({
    session, interaction, document: doc, onError: error => errors.push(error.message), onBusy: value => busy.push(value),
    metadata: { persistent: mode !== 'gallery', conversationId: 'synthetic', viewState: { currentPageId: pageId } },
  })
  const samples = { ...rasterFiles, ...svgFiles, gif: { base64: animatedImage.split(',')[1], name: 'animated.gif', mimeType: 'image/gif' } }
  const files = keys => keys.map(key => new File([Buffer.from(samples[key].base64, 'base64')], samples[key].name, { type: samples[key].mimeType }))
  t.after(() => { release(); saveNow(); upload.dispose(); session.dispose() })
  return {
    upload, busy, errors, requests, decodedSources, saved, files, session, release, saveNow,
    select: () => { state = { ...state, selectedIds: ['shape:changed'] } },
    shapes: () => session.store.allRecords().filter(r => r.typeName === 'shape'),
  }
}
test('宿主上传六格式实际字节，专用用途，元数据交公共事务；过滤TXT后剩余一次提交', async t => {
  const f = await setup(t)
  const text = new File(['synthetic'], 'unsupported.txt', { type: 'text/plain' })
  assert.equal(await f.upload.importFiles([...f.files(['png', 'portrait', 'avif', 'apng', 'jpeg', 'webp', 'gif']), text], { x: 550, y: 420 }), true)
  assert.equal(f.shapes().length, 7)
  assert.equal(f.requests.length, 7)
  assert.equal(f.decodedSources.length, 7)
  assert.ok(f.decodedSources.every(src => src.startsWith('data:image/')))
  assert.ok(f.shapes().every(shape => f.saved.has(f.session.store.get(shape.props.assetId).props.src)))
  assert.ok(f.requests.every(request => request.purpose === 'file-import'))
  assert.match(f.errors[0], /过滤/)
  await f.session.undo(); assert.equal(f.shapes().length, 0)
})
// The service checks the files against the board it has (#805): what is still being saved goes first.
test('上一步还没存完时放进图片：等它存完再上传，不丢不报错', async t => {
  const f = await setup(t, 'slow-save')
  f.session.beginGesture()
  f.session.preview([{ type: 'create_shape', id: 'shape:drawn', shapeType: 'geo' }])
  const drawn = f.session.commitGesture()
  const imported = f.upload.importFiles(f.files(['png']), { x: 100, y: 100 })
  for (let step = 0; step < 20; step++) await turn()
  assert.equal(f.requests.length, 0, '等着')
  f.saveNow()
  await drawn
  assert.equal(await imported, true)
  assert.deepEqual([f.shapes().length, f.errors], [2, []])
})
// Dropped again while a batch uploads: the next waits for it and its clean-up (#324) and is not
// lost (#400); busy from the first until the last is on the board.
test('前一批还在上传时又放进来的排在后面接着放，不丢；从第一批到最后一批都算忙', async t => {
  const f = await setup(t, 'wait')
  const first = f.upload.importFiles(f.files(['png']), { x: 100, y: 100 })
  const second = f.upload.importFiles(f.files(['jpeg']), { x: 400, y: 100 })
  while (!f.requests.length) await turn()
  for (let step = 0; step < 20; step++) await turn()
  assert.equal(f.requests.length, 1, '第二批等着')
  f.release()
  assert.deepEqual(await Promise.all([first, second]), [true, true])
  assert.equal(f.shapes().length, 2)
  assert.deepEqual(f.busy, [true, false])
})

test('SVG先准备后只解码安全字节，再上传规范结果；SVG与PNG整批一次撤销重做', async t => {
  const f = await setup(t)
  assert.equal(await f.upload.importFiles(f.files(['svg-script', 'png']), { x: 550, y: 420 }), true)
  assert.deepEqual(f.requests.map(item => item.purpose), ['file-import-prepare', 'file-import', 'file-import'])
  assert.doesNotMatch(Buffer.from(f.decodedSources[0].split(',')[1], 'base64').toString(), /script|svg-test.invalid/)
  assert.equal(f.requests[1].dataUrl, f.decodedSources[0])
  assert.equal(f.saved.size, 2); assert.equal(f.shapes().length, 2)
  assert.match(f.errors[0], /移除/)
  await f.session.undo(); assert.equal(f.shapes().length, 0)
  await f.session.redo(); assert.equal(f.shapes().length, 2)
})
for (const mode of ['decode-fail', 'gallery']) test(`SVG ${mode}不写素材、不提交`, async t => {
  const f = await setup(t, mode)
  assert.equal(await f.upload.importFiles(f.files(['svg']), { x: 0, y: 0 }), false)
  assert.deepEqual(f.requests.map(item => item.purpose), mode === 'gallery' ? [] : ['file-import-prepare'])
  assert.equal(f.saved.size, 0); assert.equal(f.shapes().length, 0)
  assert.match(f.errors[0], mode === 'gallery' ? /这一步没做成（svg-preview）/ : /损坏/)
})
test('SVG准备中销毁不解码、不最终上传、不回写已销毁视图', async t => {
  const f = await setup(t, 'wait'), pending = f.upload.importFiles(f.files(['svg']), { x: 0, y: 0 })
  await turn(); f.upload.dispose(); f.release()
  assert.equal(await pending, false); assert.equal(f.saved.size, 0); assert.equal(f.decodedSources.length, 0)
  assert.equal(f.shapes().length, 0); assert.equal(f.errors.length, 0)
})
test('SVG坏XML使混合批次零形状；8MiB批量预算在任何读解码上传前拒绝', async t => {
  const f = await setup(t)
  assert.equal(await f.upload.importFiles(f.files(['png', 'svg-bad-xml']), { x: 0, y: 0 }), false)
  assert.equal(f.shapes().length, 0)
  const before = f.requests.length, huge = new File([new Uint8Array(2 * 1024 * 1024)], 'large.svg', { type: 'image/svg+xml' })
  assert.equal(await f.upload.importFiles(Array(5).fill(huge), { x: 0, y: 0 }), false)
  assert.equal(f.requests.length, before); assert.match(f.errors.at(-1), /8 MiB/)
})
test('SVG单批原始字节8MiB正边界允许，加一字节在任何请求前拒绝', async t => {
  const f = await setup(t), wrapper = svg('<rect/><!-- -->')
  const source = wrapper.replace('<!-- -->', '<!--' + 'x'.repeat(2 * 1024 * 1024 - Buffer.byteLength(wrapper) + 1) + '-->')
  const file = new File([source], 'boundary.svg', { type: 'image/svg+xml' }), batch = Array(4).fill(file)
  assert.equal(await f.upload.importFiles(batch, { x: 0, y: 0 }), true)
  assert.equal(f.shapes().length, 4); assert.equal(f.requests.length, 8)
  assert.equal(await f.upload.importFiles([...batch, new File(['x'], 'extra.svg', { type: 'image/svg+xml' })], { x: 0, y: 0 }), false)
  assert.equal(f.requests.length, 8); assert.match(f.errors.at(-1), /8 MiB/)
})
test('SVG最终保存503明确失败，准备成功仍零素材/零形状', async t => {
  const f = await setup(t, '503')
  assert.equal(await f.upload.importFiles(f.files(['svg']), { x: 0, y: 0 }), false)
  assert.deepEqual(f.requests.map(item => item.purpose), ['file-import-prepare', 'file-import'])
  assert.equal(f.saved.size, 0); assert.equal(f.shapes().length, 0); assert.match(f.errors[0], /上传失败/)
})
for (const mode of ['503', 'decode-fail']) test(`支持项${mode}导致整批不落形状`, async t => {
  const f = await setup(t, mode)
  assert.equal(await f.upload.importFiles(f.files(['png', 'portrait']), { x: 550, y: 420 }), false)
  assert.equal(f.shapes().length, 0)
  assert.equal(f.session.state.get().revision, '0')
  assert.match(f.errors[0], mode === '503' ? /上传失败/ : /损坏/)
  assert.equal(f.saved.size, 0, '导入失败后本次此前上传的文件不能留在资料目录')
  if (mode === 'decode-fail') { assert.equal(f.requests.length, 0); assert.equal(f.saved.size, 0) }
})
for (const action of ['dispose', 'selection']) test(`异步上传期间${action}不提交、不碰已销毁视图`, async t => {
  const f = await setup(t, 'wait'), promise = f.upload.importFiles(f.files(['png']), { x: 0, y: 0 })
  if (action === 'dispose') f.upload.dispose(); else f.select()
  f.release(); assert.equal(await promise, false)
  assert.equal(f.shapes().length, 0)
  if (action === 'dispose') assert.equal(f.errors.length, 0)
  else assert.match(f.errors[0], /选择已变化/)
})
test('超出单批数量在任何上传前拒绝，伪装SVG不是栅格文件', async t => {
  const f = await setup(t), files = Array.from({ length: 101 }, () => f.files(['png'])[0])
  assert.equal(await f.upload.importFiles(files, { x: 0, y: 0 }), false)
  assert.equal(f.requests.length, 0); assert.match(f.errors[0], /100/)
  const disguised = new File(['<svg xmlns="http://www.w3.org/2000/svg"/>'], 'fake.png', { type: 'image/png' })
  assert.equal(await f.upload.importFiles([disguised], { x: 0, y: 0 }), false)
  assert.equal(f.requests.length, 0); assert.equal(f.shapes().length, 0); assert.match(f.errors[1], /损坏|格式/)
})
test('共用文件宿主一批接图片和WebM，不丢视频类型；一次撤销', async t => {
  const f = await setup(t), webm = new File([Buffer.from('1a45dfa380', 'hex')], 'synthetic.webm', { type: 'video/webm' })
  assert.equal(await f.upload.importFiles([...f.files(['png']), webm], { x: 550, y: 420 }), true)
  const shapes = f.shapes().sort((a, b) => a.x - b.x), video = shapes.find(s => s.type === 'video')
  assert.deepEqual(shapes.map(s => s.type), ['image', 'video'])
  assert.ok(shapes[0].index < video.index, '同批图片和视频的层序保留输入顺序')
  assert.equal(f.session.store.get(video.props.assetId).props.mimeType, 'video/webm')
  await f.session.undo(); assert.equal(f.shapes().length, 0)
})
test('公开剪贴板适配器：文件与HTML共存只调用一次文件回调，表单/组字/忙状态不拦粘贴', async t => {
  const snapshot = createCanvasSnapshot(), session = await createEditorSession({ transport: memoryTransport(snapshot), actor: 'file-paste' })
  const document = new EventTarget(); document.defaultView = {}
  const host = { ownerDocument: document }, adapter = createWindowClipboard({ host, transport: {}, sandbox: true })
  const interaction = createCanvasInteraction({ session, clipboard: adapter.port, viewport: { w: 1280, h: 800 } })
  const calls = [], detach = adapter.attach(interaction, { onFiles: (files, point) => { calls.push({ files, point }) } })
  t.after(() => { detach(); interaction.dispose(); session.dispose() })
  const file = new File(['synthetic'], 'synthetic.png', { type: 'image/png' })
  function paste() {
    const event = new Event('paste', { cancelable: true })
    Object.defineProperty(event, 'clipboardData', { value: { files: [file], types: ['Files', 'text/html'], getData: () => '<p>不得创建这段HTML</p>' } })
    document.dispatchEvent(event); return event
  }
  assert.equal(paste().defaultPrevented, true); await turn()
  assert.equal(calls.length, 1); assert.equal(calls[0].files[0], file); assert.deepEqual(calls[0].point, { x: 640, y: 400 })
  assert.equal(adapter.inspect().reads, 0)
  interaction.dispatch({ type: 'pointer_move', time: 1, point: { x: 900, y: 610 } })
  await interaction.runAction('paste-at-cursor')
  assert.equal(paste().defaultPrevented, true); await turn()
  assert.deepEqual(calls[1].point, { x: 900, y: 610 })
  for (const context of [{ owner: 'form' }, { owner: 'canvas', isComposing: true }]) {
    interaction.setInputContext(context); assert.equal(paste().defaultPrevented, false); await turn()
  }
  interaction.setInputContext({ owner: 'canvas' }); session.beginGesture()
  assert.equal(paste().defaultPrevented, false); session.cancelGesture()
  assert.equal(calls.length, 2); assert.equal(adapter.inspect().reads, 0)
})
