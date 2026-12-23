import '../tools/test-sandbox.mjs'
import '../tools/renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvasSnapshot } from '../model/index.js'
import { createCanvasInteraction, createEditorSession, createExternalClipboardContent, executeCanvasCommands, planClipboardPaste, plainTextDocument } from '../engine/index.js'
import { getShapePageBounds, getTextLayoutStats, textLayout } from '../renderer/geometry.js'
import { doc, h, li, link, ol, p, show, t, ul } from '../tools/renderer-preview/text-format-cases.js'
import { memoryHost, snapshotOf } from './fixtures/editor-session-fixture.mjs'

const read = richText => createExternalClipboardContent({ type: 'text', richText })
const A = 'https://example.invalid/a', full = { href: A, target: '_blank', rel: 'noopener noreferrer nofollow', class: null, title: null }

test('编辑器自己能做出的格式都收，内容逐字保留', () => {
  for (const content of [
    doc(p(t('a', 'bold', 'italic', 'code', 'highlight', 'strike', 'underline', { type: 'link', attrs: full }))),
    doc(p(t('x', link('mailto:a@example.invalid')), t('y', link('tel:123')))),
    doc(...[1, 2, 3, 4, 5, 6].map(level => h(level, t(`h${level}`)))),
    doc({ type: 'heading', attrs: { level: 2, dir: 'rtl' }, content: [t('שלום')] }, { ...p(t('abc')), attrs: { dir: 'ltr' } }, { ...p(), attrs: { dir: null } }),
    doc(ul(li(p(t('a')), ul(li(p(t('b')))), h(2, t('c'))), li(p())), { ...ol(li(p(t('n')))), attrs: { start: -3, type: 'a' } }),
    doc(p(t('a', 'code'), { type: 'hardBreak', marks: [{ type: 'code' }] }, t('b', 'code'))),
    doc(p(t('مرحبا 42 שלום \u2067x\u2069'))),
  ]) assert.deepEqual(read(content).shapes[0].props.richText, content)
})

test('编辑器做不出的格式、多余属性、打不开的地址和坏结构整次拒绝', () => {
  const marked = (...marks) => doc(p({ type: 'text', text: 'x', marks }))
  for (const content of [
    doc({ type: 'blockquote', content: [p(t('x'))] }), doc({ type: 'codeBlock', content: [t('x')] }), doc({ type: 'horizontalRule' }, p(t('x'))), doc(t('x')), doc(li(p(t('x')))), doc(p(p(t('x')))),
    doc(h(0, t('x'))), doc(h(7, t('x'))), doc(h('2', t('x'))), doc(h(1.5, t('x'))), doc({ type: 'heading', content: [t('x')] }), doc({ type: 'heading', attrs: {}, content: [t('x')] }),
    doc(ul()), doc(p(t('x')), { type: 'bulletList' }), doc(ul(p(t('x')))), doc(ul(li())), doc(ul(li(h(1, t('x'))))), doc(ul(li(p(t('x')), t('y')))),
    doc({ ...ol(li(p(t('x')))), attrs: { start: 1.5 } }), doc({ ...ol(li(p(t('x')))), attrs: { start: 1e12 } }), doc({ ...ol(li(p(t('x')))), attrs: { start: 1, type: 'disc' } }), doc({ ...ul(li(p(t('x')))), attrs: { start: 1 } }),
    doc({ ...p(t('x')), attrs: { dir: 'auto' } }), doc({ ...p(t('x')), attrs: { style: 'color:red' } }), doc({ ...p(t('x')), attrs: [] }), doc(ul({ ...li(p(t('x'))), attrs: { dir: 'rtl' } })),
    doc({ type: 'blockquote', content: [li(p(t('x')))] }), doc({ ...p(t('x')), marks: [] }), doc(ul({ ...li(p(t('x'))), marks: [] })), doc(ul({ type: 'heading', content: [p(t('x'))] })),
    doc(p({ type: 'text', text: 'x', attrs: {} })), { type: 'paragraph', content: [p(t('x'))] },
    marked({ type: 'textStyle' }), marked({ type: 'bold', attrs: { x: 1 } }), marked({ type: 'bold' }, { type: 'bold' }), marked(null), doc(p({ type: 'text', text: 'x', marks: {} })),
    marked({ type: 'link' }), marked({ type: 'link', attrs: {} }), marked({ type: 'link', attrs: { href: 'javascript:alert(1)' } }), marked({ type: 'link', attrs: { href: '/rel' } }), marked({ type: 'link', attrs: { href: 'https://user:pass@example.invalid' } }),
    marked({ type: 'link', attrs: { ...full, class: 'evil' } }), marked({ type: 'link', attrs: { ...full, target: '_self' } }), marked({ type: 'link', attrs: { ...full, rel: 'opener' } }), marked({ type: 'link', attrs: { ...full, onclick: 'x' } }), marked({ type: 'link', attrs: full, extra: 1 }),
    doc(p({ type: 'hardBreak', attrs: {} }, t('x'))), doc(p({ type: 'text', text: '' }, t('x'))), doc(p({ type: 'text', text: 5 })), doc(p({ type: 'image' }, t('x'))), doc(p(null)), doc(), { type: 'doc' }, { ...doc(p(t('x'))), attrs: { dir: 'auto' } }, p(t('x')),
  ]) assert.throws(() => read(content), /外部/, JSON.stringify(content))
  for (const content of [doc(p()), doc(p(t('  \n'))), doc(p({ type: 'hardBreak' })), doc(ul(li(p())))]) assert.equal(read(content), null)
  assert.ok(read(doc(p(t('a')), p(t(' ')))))
})

// Legacy readings, 2026-11-30. A carriage return is the one difference: the old
// editor left it in the text.
for (const [input, expected] of [
  ['one\ntwo\n\nthree', 'p("one") p("two") p() p("three")'], ['a\tb  c', 'p("a  b  c")'], ['a\t\tb', 'p("a    b")'], ['one\n', 'p("one")'], ['a  \nb \n\n', 'p("a") p("b")'],
  ['\n\n  one  ', 'p() p() p("one")'], ['    a\n      b\n\tc', 'p("  a") p("    b") p("c")'], ['  a\n \n    b', 'p("a") p() p("  b")'], ['\ta\n\t\tb', 'p("a") p("  b")'], ['  a\n\tb', 'p("a") p("b")'],
  ['\u00a0a\n\u00a0b', 'p("a") p("b")'], ['\n  a\n  b', 'p() p("a") p("b")'], ['a\u200bb', 'p("a\u200bb")'], ['# h\n- a\n**b** `c`', 'p("# h") p("- a") p("**b** `c`")'], ['see https://example.invalid/p now', 'p("see https://example.invalid/p now")'],
  ['<b>a</b>\n<script>x</script>', 'p("<b>a</b>") p("<script>x</script>")'], ['a\r\nb\rc', 'p("a") p("b") p("c")'],
]) test(`纯文本成段：${JSON.stringify(input)}`, () => assert.equal(show(plainTextDocument(input)), expected))

test('很长的纯文本也不会因为行数太多而出错', () => {
  const content = plainTextDocument(Array.from({ length: 60000 }, (_, i) => `  ${i}`).join('\n')).content
  assert.equal(content.length, 60000); assert.deepEqual(content[59999], p(t('59999')))
})

test('很长的一行只量一次，不逐词试，免得卡住', () => {
  const before = getTextLayoutStats().measurements, { shapes: [shape] } = read(doc(p(t(words(300)))))
  assert.ok(textLayout(shape.props).w > 10000)
  assert.ok(getTextLayoutStats().measurements - before < 10, `量了 ${getTextLayoutStats().measurements - before} 次`)
})

async function editor(run, { text, commands = [], viewport = { w: 1280, h: 800 }, camera = { x: 0, y: 0, z: 1 } }) {
  const host = memoryHost(), reads = []
  if (commands.length) await host.remote(commands)
  const session = await createEditorSession({ transport: host.transport, actor: 'ui:external' })
  const state = { content: () => read(text), placement: 'text' }
  const ui = createCanvasInteraction({ session, viewport, camera, toolIds: ['select', 'hand', 'text'], clipboard: { async read(options) { reads.push(options); return { kind: 'external-content', placement: state.placement, content: state.content(), notice: null } }, async write() {} } })
  run.after(() => { ui.dispose(); session.dispose() })
  const paste = async () => { assert.deepEqual((await ui.runAction('paste')).reason, undefined); const shape = session.store.get(ui.state.get().selectedIds[0]); return { shape, bounds: getShapePageBounds(snapshotOf(session), shape.id) } }
  return { host, session, ui, reads, state, paste }
}
const near = (actual, expected, message) => assert.ok(Math.abs(actual - expected) <= .01, `${message}：${actual} ≠ ${expected}`)
const words = n => Array(n).fill('word').join(' '), lines = n => doc(...Array.from({ length: n }, (_, i) => p(t(`line ${i}`))))

// Width, alignment and place in a view of 1280 × 800, read from the old editor in
// the same view. [name, document, camera, width or 'auto', alignment, middle x, top]
for (const [name, text, camera, width, align, x, top] of [
  ['一行居中', doc(p(t('aa'))), null, 'auto', 'middle', 640, 383.8], ['标题一行居中', doc(h(2, t('head'))), null, 'auto', 'middle', 640], ['几段靠行首', doc(p(t('aa')), p(t('bb'))), null, 'auto', 'start', 640, 367.6],
  ['一行太长时宽 920', doc(p(t(words(60)))), null, 920, 'start', 640], ['几段太长时宽为视口的九成', doc(p(t(words(60))), p(t('short'))), null, 1152, 'start', 640],
  ['放大两倍', doc(p(t(words(60)))), { x: -100, y: -50, z: 2 }, 576, 'start', 420], ['放大四倍', doc(p(t(words(60)))), { x: -100, y: -50, z: 4 }, 288, 'start', 260, 90], ['放大八倍，一行至少 200', doc(p(t(words(60)))), { x: 0, y: 0, z: 8 }, 200, 'start', 80, 40], ['放大八倍，几段不设下限', doc(p(t(words(60))), p(t('x'))), { x: 0, y: 0, z: 8 }, 144, 'start', 80, 40],
  ['缩小一半，一行仍是 920', doc(p(t(words(60)))), { x: 300, y: 200, z: .5 }, 920, 'start', 980], ['缩小一半，几段按视口', doc(p(t(words(60))), p(t(words(60)))), { x: 300, y: 200, z: .5 }, 2304, 'start', 980],
  ['太高时离视口顶 40', lines(60), null, 'auto', 'start', 640, 40], ['缩小后仍按画布单位离顶 40', lines(120), { x: 0, y: 0, z: .5 }, 'auto', 'start', 1280, 40], ['刚好放得下就居中', lines(22), null, 'auto', 'start', 640, 43.6], ['再多两行就贴顶', lines(24), null, 'auto', 'start', 640, 40],
  ['换行分开的几行靠行首', doc(p(t('a'), { type: 'hardBreak' }, t('b'))), null, 'auto', 'start', 640], ['列表靠行首', doc(ul(li(p(t('a'))), li(p(t('longer'))))), null, 'auto', 'start', 640],
  ['从右往左的几段也存行首，各行自己靠右', doc(p(t('שלום')), p(t('abc'))), null, 'auto', 'start', 640], ['从右往左太长', doc(p(t(Array(60).fill('שלום').join(' ')))), null, 920, 'start', 640],
]) test(`贴到画布的大小与落点：${name}`, async run => {
  const { host, paste } = await editor(run, { text, ...(camera && { camera }) }), { shape, bounds } = await paste()
  assert.equal(host.commits.length, 1); assert.equal(shape.parentId, 'page:page')
  assert.deepEqual([shape.props.autoSize ? 'auto' : shape.props.w, shape.props.textAlign], [width, align])
  near(bounds.x + bounds.w / 2, x, '左右居中')
  if (top === undefined) { const view = camera ? 400 / camera.z - camera.y : 400; near(bounds.y + bounds.h / 2, view, '上下居中') } else assert.ok(Math.abs(bounds.y - top) <= .1, `${bounds.y} ≠ ${top}`)
})

test('贴进来的文字用当前样式，并按这个样式的大小居中', async run => {
  const { ui, paste } = await editor(run, { text: doc(p(t('aa'))) })
  const first = await paste()
  assert.deepEqual([first.shape.props.font, first.shape.props.size, first.shape.props.color, first.shape.opacity], ['draw', 'm', 'black', 1])
  ui.select('clear'); await ui.setStyles({ font: 'sans', size: 'xl', color: 'red', opacity: .5, textAlign: 'end' })
  const { shape, bounds } = await paste()
  assert.deepEqual([shape.props.font, shape.props.size, shape.props.color, shape.opacity, shape.props.textAlign], ['sans', 'xl', 'red', .5, 'middle'])
  near(bounds.x + bounds.w / 2, 640, '左右'); near(bounds.y + bounds.h / 2, 400, '上下')
})

test('放不放得下按当前样式算，几段时对齐不跟当前样式', async run => {
  const { ui, paste } = await editor(run, { text: doc(p(t(words(12)))) })
  assert.equal((await paste()).shape.props.autoSize, true)
  ui.select('clear'); await ui.setStyles({ font: 'mono', size: 'xl', textAlign: 'end' })
  const { shape } = await paste()
  assert.deepEqual([shape.props.autoSize, shape.props.w, shape.props.textAlign], [false, 920, 'start'])
})

test('宿主说是文字却给了别的内容、或给了旧的落点时，整次拒绝', async run => {
  const geo = createExternalClipboardContent({ type: 'excalidraw', shapes: [{ geo: 'rectangle', x: 0, y: 0, w: 10, h: 10, rotation: 0, size: 'm', color: 'black', fill: 'none', dash: 'solid', opacity: 1 }] })
  const text = read(doc(p(t('aa')))), [shape] = text.shapes, two = { ...text, shapes: [shape, { ...shape, id: 'shape:two' }], rootIds: [shape.id, 'shape:two'], origin: { ...text.origin, parents: { ...text.origin.parents, 'shape:two': 'page:page' } } }
  for (const [content, placement] of [[geo, 'text'], [two, 'text'], [text, 'default']]) {
    const { ui, host, state } = await editor(run, {})
    Object.assign(state, { content: () => content, placement })
    // The content refused by the clipboard's own check (still in its words until #543), or the placement by the interaction.
    const refused = error => /外部文字内容无效/.test(error.message) || /placement/.test(error.detail)
    await assert.rejects(async () => ui.runAction('paste'), refused)
    assert.equal(host.commits.length, 0)
  }
})

const move = (ui, x, y, held = {}) => ui.dispatch({ type: 'pointer_move', time: 1, point: { x, y }, pointerId: 1, button: -1, buttons: 0, ...held })
test('偏好在指针处粘贴时以指针为中心，同样不高过视口顶 40', async run => {
  const { ui, paste } = await editor(run, { text: doc(p(t('aa'))) })
  move(ui, 700, 420); ui.runAction('paste-at-cursor')
  let { bounds } = await paste(); near(bounds.x + bounds.w / 2, 700, '左右'); near(bounds.y + bounds.h / 2, 420, '上下')
  move(ui, 700, 10); ({ bounds } = await paste()); near(bounds.y, 40, '顶')
})

const frame = (x, y, w = 400, hh = 300) => ({ type: 'create_shape', id: 'shape:frame', shapeType: 'frame', x, y, props: { w, h: hh } })
const group = [['g1', 100], ['g2', 300]].map(([id, at]) => ({ type: 'create_shape', id: `shape:${id}`, shapeType: 'geo', x: at, y: at, props: { w: 100, h: 100, fill: 'solid' } }))
for (const [name, text, commands, parent, act] of [
  ['左上角在画框里就进画框', doc(p(t('aa'))), [frame(390, 200, 500, 400)], 'shape:frame'], ['左上角在画框外就不进', doc(p(t('aa'))), [frame(650, 380)], 'page:page'], ['比画框宽的文字不进，免得被裁掉', doc(p(t(words(60)))), [frame(390, 200, 500, 400)], 'page:page'],
  ['指针处粘贴进指针下的画框', doc(p(t('aa'))), [frame(650, 380)], 'shape:frame', ui => { move(ui, 700, 420); ui.runAction('paste-at-cursor') }],
  ['只选中画框不改变去处', doc(p(t('aa'))), [frame(650, 380)], 'page:page', ui => ui.select('all')], ['锁住的画框不进', doc(p(t('aa'))), [frame(390, 200, 500, 400), { type: 'update', id: 'shape:frame', changes: { isLocked: true } }], 'page:page'],
  ['正在编辑的组优先', doc(p(t('aa'))), [...group, { type: 'group_shapes', ids: ['shape:g1', 'shape:g2'], groupId: 'shape:group' }], 'shape:group', async ui => {
    for (let i = 0; i < 2; i++) for (const type of ['pointer_down', 'pointer_up']) await ui.dispatch({ type, time: 1 + i * 1000, point: { x: 150, y: 150 }, pointerId: 1, button: 0, buttons: type === 'pointer_down' ? 1 : 0 })
    assert.equal(ui.state.get().focusedGroupId, 'shape:group')
  }],
]) test(`贴到画布的去处：${name}`, async run => {
  const { ui, paste } = await editor(run, { text, commands })
  await act?.(ui)
  const { shape, bounds } = await paste(), atCursor = ui.state.get().pasteAtCursor
  assert.equal(shape.parentId, parent)
  near(bounds.x + bounds.w / 2, atCursor ? 700 : 640, '左右'); near(bounds.y + bounds.h / 2, atCursor ? 420 : 400, '上下')
})

test('选中一叠幻灯片时文字贴到它中间，哪怕那里在视口外', () => {
  const content = read(doc(p(t('aa'))))
  const board = executeCanvasCommands(createCanvasSnapshot(), [{ ...frame(3000, 100), meta: { cowartAiSlides: true } }, { type: 'create_shape', id: 'shape:other', shapeType: 'geo', x: 0, y: 0 }]).snapshot
  const at = options => planClipboardPaste(board, content, { viewport: { x: 0, y: 0, w: 1280, h: 800 }, strategy: 'text', ...options })
  const place = plan => { const result = executeCanvasCommands(board, [{ type: 'paste_content', content, ...plan }]), box = getShapePageBounds(result.snapshot, result.results[0].rootIds[0]); return [Math.round(box.x + box.w / 2), Math.round(box.y + box.h / 2)] }
  const selected = at({ selectedIds: ['shape:frame'] })
  assert.equal(selected.parentId, 'shape:frame'); assert.deepEqual(place(selected), [3200, 250])
  assert.deepEqual(place(at({ selectedIds: ['shape:frame'], viewport: { x: 9000, y: 9000, w: 1280, h: 800 } })), [3200, 250])
  assert.equal(at({ selectedIds: ['shape:frame', 'shape:other'] }).parentId, 'page:page'); assert.equal(at({}).parentId, 'page:page')
})

test('组藏在画框里、落点却在画框外时，不进组，免得被裁掉', () => {
  const content = read(doc(p(t('aa'))))
  const board = executeCanvasCommands(createCanvasSnapshot(), [frame(0, 0, 500, 500), ...group.map(command => ({ ...command, parentId: 'shape:frame' })), { type: 'group_shapes', ids: ['shape:g1', 'shape:g2'], groupId: 'shape:group' }]).snapshot
  const at = point => planClipboardPaste(board, content, { viewport: { x: 0, y: 0, w: 1280, h: 800 }, strategy: 'text', focusedGroupId: 'shape:group', atCursor: true, point }).parentId
  assert.equal(board.store['shape:group'].parentId, 'shape:frame')
  assert.deepEqual([at({ x: 200, y: 200 }), at({ x: 800, y: 600 })], ['shape:group', 'page:page'])
})

test('按着 Shift 粘贴时只要纯文本，松开、失去输入或换一帧都不会弄错', async run => {
  const { ui, reads, paste } = await editor(run, { text: doc(p(t('aa'))) }), key = (type, key, held = {}) => ui.dispatch({ type, time: 2, key, code: key === 'Shift' ? 'ShiftLeft' : `Key${key.toUpperCase()}`, ...held })
  await paste()
  key('key_down', 'Shift', { shiftKey: true }); await paste()
  ui.dispatch({ type: 'frame', time: 2 }); await paste()
  await key('key_down', 'V', { shiftKey: true, metaKey: true })
  key('key_up', 'Shift'); await paste()
  key('key_down', 'Shift', { shiftKey: true }); ui.setInputContext({ owner: 'form' }); ui.setInputContext({ owner: 'canvas' }); await paste()
  move(ui, 10, 10, { time: 3, shiftKey: true }); await paste()
  move(ui, 11, 11, { time: 4 }); await paste()
  assert.deepEqual(reads.map(options => options.plainText), [false, true, true, true, false, false, true, false])
})

test('保存期间、撤销重做时和别的输入归属里松开的 Shift 也算数', async run => {
  const { ui, session, reads, paste } = await editor(run, { text: doc(p(t('aa'))) }), key = (type, key, held = {}) => ui.dispatch({ type, time: 2, key, code: key === 'Shift' ? 'ShiftLeft' : `Key${key.toUpperCase()}`, ...held })
  key('key_down', 'Shift', { shiftKey: true })
  const saving = session.commitCommands([{ type: 'create_shape', id: 'shape:saving', shapeType: 'geo' }])
  assert.equal(session.state.get().isSubmitting, true)
  key('key_up', 'Shift'); await saving; await new Promise(done => setTimeout(done)); await paste()
  await assert.rejects(key('key_down', 'Z', { shiftKey: true, metaKey: true })); await paste()
  await assert.rejects(key('key_down', 'z', { metaKey: true })); await paste()
  key('key_down', 'Shift', { shiftKey: true }); ui.setInputContext({ owner: 'form' }); key('key_down', 'Shift', { shiftKey: true }); key('key_up', 'Shift'); ui.setInputContext({ owner: 'canvas' }); await paste()
  assert.deepEqual(reads.map(options => options.plainText), [false, true, false, false])
})

test('画布上的一条粘贴命令不经界面也照样校验', () => {
  const content = read(doc(h(1, t('a')))), result = executeCanvasCommands(createCanvasSnapshot(), [{ type: 'paste_content', content }])
  assert.equal(show(result.snapshot.store[result.results[0].rootIds[0]].props.richText), 'h1("a")')
})
