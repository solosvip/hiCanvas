import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { creationFixture } from './creation-test-fixture.mjs'
import { pointOnWords, textLayout, getConnectionGeometry, createConnectionContext, getShapeTextLayout } from '../renderer/geometry.js'

// Clicking what is selected, double clicks and arrows dragged by their words. Every
// expectation was read from the isolated legacy editor with native input, 2026-12-01
// (J01-J13), except where "on purpose" says otherwise.
const doc = text => ({ type: 'doc', content: [{ type: 'paragraph', ...(text && { content: [{ type: 'text', text }] }) }] })
const create = (id, shapeType, x, y, props = {}, extra = {}) => ({ type: 'create_shape', id: `shape:${id}`, shapeType, x, y, props, ...extra })
const geo = (id, x, y, w = 200, h = 160, props, extra) => create(id, 'geo', x, y, { w, h, fill: 'solid', ...props }, extra)
const frame = (id, x, y, w = 300, h = 200, extra) => create(id, 'frame', x, y, { w, h, name: id }, extra)
const arrow = (id, x, y, w, h = 0, props) => create(id, 'arrow', x, y, { start: { x: 0, y: 0 }, end: { x: w, y: h }, richText: doc('Lab'), ...props })
const line = (id, x, y) => create(id, 'line', x, y, { points: { a1: { id: 'a1', index: 'a1', x: 0, y: 0 }, a2: { id: 'a2', index: 'a2', x: 200, y: 0 } } })
const card = { type: 'put', record: { id: 'shape:a', typeName: 'shape', type: 'bookmark', parentId: 'page:page', index: 'a1', x: 300, y: 200, rotation: 0, isLocked: false, opacity: 1, meta: {}, props: { w: 300, h: 320, assetId: null, url: 'https://example.invalid' } } }
const group = (id, ...ids) => ({ type: 'group_shapes', ids: ids.map(value => `shape:${value}`), groupId: `shape:${id}` })
const name = id => id && id.replace('shape:', '')

async function board(commands, run, options = {}) {
  const f = await creationFixture({ commands, measureFrameTitle: text => text.length * 7 + 12, ...options }), state = () => f.interaction.state.get()
  const click = async (x, y, extra) => { f.wait(); f.pointer('move', x, y, { buttons: 0 }); return f.click(x, y, extra) }
  const double = async (x, y, extra) => { await click(x, y, extra); await f.click(x, y, extra) }
  const press = (x, y, extra) => { f.wait(); f.pointer('down', x, y, extra) }, drag = (x, y, extra) => f.pointer('move', x, y, extra)
  const seen = () => [state().selectedIds.map(name), name(state().focusedGroupId)], editing = () => name(state().textEditing?.id) || null
  try { return await run({ ...f, f, state, click, double, press, drag, seen, editing, calm: () => f.interaction.editText({ type: 'finish' }), shape: id => f.shapes().find(shape => shape.id === `shape:${id}`), now: id => f.session.store.get(`shape:${id}`), hover: (x, y) => { f.pointer('move', x, y, { buttons: 0 }); return name(state().hoveredId) } }) } finally { f.close() }
}

test('再点一下选中的对象，点在它的字上就写字，光标给松开的地方', async () => {
  for (const [what, command, on, off] of [['图形', geo('a', 300, 200, 300, 240, { richText: doc('Label') }), [450, 320], [330, 230]], ['空图形', geo('a', 300, 200, 300, 240), [450, 320], [330, 230]], ['空心', geo('a', 300, 200, 300, 240, { fill: 'none' }), [450, 320], [330, 230]],
    ['文字', create('a', 'text', 300, 250, { richText: doc('Plenty words'), autoSize: true }), [360, 265], null], ['便签', create('a', 'note', 300, 200), [400, 300], [320, 220]], ['箭头', arrow('a', 300, 300, 400), [484, 305], [380, 300]], ['画框', frame('a', 300, 250), [305, 236], [450, 250]]]) await board([command], async ({ state, click, editing, calm, f }) => {
    f.interaction.select('all'); f.pointer('move', ...on, { buttons: 0 })
    if (off) { await click(...off); assert.equal(editing(), null, `${what} 别处`); assert.deepEqual(state().selectedIds, ['shape:a'], what) }
    await click(...on); assert.equal(editing(), 'a', what); assert.deepEqual(state().textEditing.pointer, { x: on[0], y: on[1] }, what); await calm()
    f.interaction.select('clear'); f.interaction.select('clear'); if (what !== '空心') { await click(...on); assert.deepEqual([editing(), state().selectedIds], [null, ['shape:a']], `${what} 第一下`) }
  })
})

test('画框名字的四边一点不多：手指点在名字下面、上面、左右各差一像素', async () => {
  // A finger: for a mouse the frame's own top edge, a handle now, comes before the last 8 pixels.
  for (const [point, expected] of [[[400, 249], 'long'], [[400, 251], null], [[400, 257], null], [[400, 223], 'long'], [[400, 221], null], [[294, 225], 'long'], [[292, 225], null], [[472, 236], 'long'], [[474, 236], null]]) await board([create('long', 'frame', 300, 250, { w: 400, h: 200, name: 'A rather long name' + 'a'.repeat(6) })], async ({ f, click, editing }) => {
    f.interaction.select('all'); await click(...point, { pointerType: 'touch' }); assert.equal(editing(), expected, String(point))
  })
})

test('没有字的对象再点一下不打开', async () => {
  for (const [what, command, point] of [['图片', create('a', 'image', 300, 200, { w: 200, h: 160 }), [400, 280]], ['线条', line('a', 300, 300), [360, 300]], ['网页', create('a', 'embed', 300, 200, { w: 300, h: 200, url: 'https://www.youtube.com/watch?v=abcdefghijk' }), [450, 300]], ['书签', card, [450, 300]]]) await board([command], async ({ f, state, click }) => {
    f.interaction.select('all'); await click(...point)
    assert.deepEqual([state().selectedIds, state().textEditing, state().croppingId ?? null, state().interactingEmbedId ?? null], [['shape:a'], null, null, null], what)
  })
})

test('按着 Shift、Ctrl、Cmd 不写字，Alt 写；选了几个时只选点中的那个，移过 4 像素是拖动，松开的地方算数', async () => {
  await board([geo('a', 300, 200, 300, 240), geo('b', 700, 200)], async ({ f, click, seen, editing, calm, press, drag, pointer }) => {
    for (const [extra, left] of [[{ shiftKey: true }, []], [{ ctrlKey: true }, ['a']], [{ metaKey: true }, ['a']]]) { f.interaction.select('clear'); await click(330, 230); await click(450, 320, extra); assert.deepEqual([editing(), seen()[0]], [null, left], JSON.stringify(extra)) }
    f.interaction.select('clear'); await click(330, 230); await click(450, 320, { altKey: true }); assert.equal(editing(), 'a', 'Alt'); await calm()
    f.interaction.select('all'); await click(450, 320); assert.deepEqual([editing(), seen()[0]], [null, ['a']], '选了两个'); await click(450, 320); assert.equal(editing(), 'a'); await calm()
    press(450, 320); drag(455, 320); await pointer('up', 455, 320); assert.equal(editing(), null, '拖动')
    // The label of an empty shape of 300 by 240 is 100 wide: from 400 to 500.
    for (const [from, to, expected] of [[398, 402, 'a'], [402, 398, null], [498, 502, null], [502, 498, 'a']]) { const dx = f.session.store.get('shape:a').x - 300; press(from + dx, 320); drag(to + dx, 320); await pointer('up', to + dx, 320); assert.equal(editing(), expected, `${from} → ${to}`); if (expected) { assert.equal(f.interaction.state.get().textEditing.pointer.x, to + dx); await calm() } }
    press(450, 320); drag(452, 320); await pointer('cancel', 452, 320); assert.equal(editing(), null, '取消'); f.pointer('down', 450, 320, { button: 2, buttons: 2 }); await pointer('up', 450, 320, { button: 2 }); assert.equal(editing(), null, '右键')
  })
  await board([geo('a', 300, 200, 300, 240, {}, { isLocked: true }), geo('b', 700, 200)].map(({ isLocked, ...command }) => command).concat({ type: 'update', id: 'shape:a', changes: { isLocked: true } }), async ({ f, click, editing }) => { f.interaction.select('all'); await click(450, 320); await click(450, 320); assert.equal(editing(), null, '锁定的') })
})

test('框选、涂抹停在字上不写字；第二下按住框选也不写字；Shift 点盖住字的另一个只是加上', async () => {
  const label = [geo('a', 300, 200, 300, 240), geo('b', 700, 200)]
  for (const held of [{}, { altKey: true }]) await board(label, async ({ f, click, press, drag, pointer, seen, editing, state }) => {
    await click(330, 230); press(260, 320, held); drag(350, 320, held); drag(450, 320, held); await pointer('up', 450, 320, held); assert.deepEqual([seen()[0], editing(), state().mode], [['a'], null, 'idle'], JSON.stringify(held))
    f.interaction.select('clear'); await click(260, 500, held); f.pointer('down', 260, 500, held); drag(280, 480, held); await pointer('up', 280, 480, held); assert.deepEqual([editing(), f.shapes().length], [null, 2], '第二下按住拖')
  })
  await board([geo('a', 300, 200, 300, 240), geo('b', 440, 300, 100, 100)], async ({ click, seen, editing }) => { await click(330, 230); await click(450, 320, { shiftKey: true }); assert.deepEqual([seen()[0], editing()], [['a', 'b'], null]) })
})

test('被别的东西盖住的地方点到的是它；字上的链接只打开', async () => {
  await board([geo('a', 300, 200, 300, 240), geo('b', 440, 300, 100, 100)], async ({ click, seen, editing }) => { await click(330, 230); await click(450, 320); assert.deepEqual([editing(), seen()[0]], [null, ['b']]) })
  const opened = [], linked = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Link words', marks: [{ type: 'link', attrs: { href: 'https://example.invalid/' } }] }] }] }
  await board([create('a', 'text', 300, 250, { richText: linked, autoSize: true })], async ({ f, click, editing }) => { f.interaction.select('all'); await click(340, 265); assert.deepEqual([opened, editing()], [['https://example.invalid/'], null]) }, { openLink: url => { opened.push(url); return true } })
})

test('Enter 和双击全选，再点一下才有光标；公开入口也全选', async () => {
  await board([geo('a', 300, 200, 300, 240, { richText: doc('Label') })], async ({ f, double, key, editing, state, calm }) => {
    f.interaction.select('all'); key('Enter'); assert.deepEqual([editing(), state().textEditing.pointer], ['a', null]); await calm()
    f.interaction.select('clear'); await double(450, 320); assert.deepEqual([editing(), state().textEditing.pointer], ['a', null]); await calm()
    f.interaction.editText({ type: 'begin', id: 'shape:a' }); assert.equal(state().textEditing.pointer, null)
  })
})

const nested = [geo('a', 300, 200, 120, 100), geo('b', 460, 200, 120, 100), group('in', 'a', 'b'), geo('c', 660, 200, 120, 100), group('out', 'in', 'c'), geo('z', 860, 200, 120, 100)]
test('点选中的组：一下进一层，直到里面的对象；拖动还是整组；组里的空处离开', async () => {
  await board(nested, async ({ f, click, seen, editing, press, drag, pointer, key, hover }) => {
    assert.equal(hover(360, 250), 'out'); await click(360, 250); assert.deepEqual(seen(), [['out'], 'page:page']); assert.equal(hover(360, 250), 'a', '选中以后悬停到底'); f.interaction.select('clear'); press(360, 250); assert.equal(name(f.interaction.state.get().hoveredId), 'out', '按下那一刻还是整组'); await pointer('up', 360, 250); assert.equal(hover(620, 250), null, '组里的空处')
    await click(360, 250); assert.deepEqual(seen(), [['in'], 'out']); await click(360, 250); assert.deepEqual([...seen(), editing()], [['a'], 'in', null]); await click(360, 250); assert.equal(editing(), 'a'); await f.interaction.editText({ type: 'finish' })
    await click(520, 250); assert.deepEqual(seen(), [['b'], 'in']); await click(720, 250); assert.deepEqual(seen(), [['c'], 'out']); await click(620, 250); assert.deepEqual(seen(), [[], 'page:page'], '空处')
    await click(360, 250); press(360, 250); drag(380, 270); assert.deepEqual([f.interaction.state.get().mode, ...seen()], ['dragging', ['out'], 'page:page']); key('Escape'); await pointer('up', 380, 270)
    await click(360, 250, { altKey: true }); assert.deepEqual(seen(), [['in'], 'out'], 'Alt 一样')
  })
  await board(nested, async ({ f, click, seen, hover }) => { f.interaction.select('all'); assert.deepEqual(seen()[0], ['out', 'z']); assert.equal(hover(360, 250), 'a', '和别的一起选中也悬停到底'); await click(360, 250); assert.deepEqual(seen(), [['in'], 'out'], '和别的一起选中'); f.pointer('down', 360, 250); assert.equal(name(f.interaction.state.get().hoveredId), 'a', '按住时也是') })
  await board([geo('a', 300, 200, 200, 160, { fill: 'none' }), geo('b', 560, 200), group('g', 'a', 'b')], async ({ click, seen, hover }) => { await click(660, 280); await click(400, 280); assert.deepEqual(seen(), [['a'], 'g'], '空心成员的标签处'); assert.equal(hover(400, 280), null) })
})

test('按着 Shift 点组：只选它时换成里面的，和别的一起时去掉组、加上成员；不留祖先和后代', async () => {
  const shift = { shiftKey: true }, two = [geo('a', 300, 200, 120, 100), geo('b', 460, 200, 120, 100), group('g', 'a', 'b'), geo('z', 860, 200, 120, 100)]
  await board(two, async ({ f, click, seen }) => {
    await click(360, 250, shift); assert.deepEqual(seen(), [['g'], 'page:page']); await click(360, 250, shift); assert.deepEqual(seen(), [['a'], 'g']); f.interaction.select('clear'); f.interaction.select('clear')
    f.interaction.select('all'); await click(360, 250, shift); assert.deepEqual(seen(), [['z', 'a'], 'page:page']); await click(520, 250, shift); assert.deepEqual(seen()[0], ['z', 'g'], '加上组就去掉它里面的')
    await click(920, 250, shift); assert.deepEqual(seen()[0], ['g'], '再点去掉')
  })
})

test('双击组里的东西直接打开它并全选；嵌套的组只进一层；Shift 双击只选中', async () => {
  await board(nested, async ({ f, double, seen, editing, state, calm }) => {
    for (const point of [[720, 250], [665, 205]]) { await double(...point); assert.deepEqual([editing(), seen()[1], state().textEditing.pointer], ['c', 'out', null], String(point)); await calm(); f.interaction.select('clear'); f.interaction.select('clear') }
    await double(360, 250); assert.deepEqual([...seen(), editing()], [['a'], 'in', null]); for (let i = 0; i < 4; i++) f.interaction.select('clear')
    await double(720, 250, { shiftKey: true }); assert.deepEqual([...seen(), editing()], [['c'], 'out', null]); for (let i = 0; i < 4; i++) f.interaction.select('clear')
    await double(920, 250, { shiftKey: true }); assert.deepEqual([editing(), f.shapes().length], [null, 6], 'Shift 双击不写字也不新建')
  })
  await board([create('a', 'image', 300, 200, { w: 200, h: 160 }), geo('b', 560, 200), group('g', 'a', 'b')], async ({ double, seen, state }) => { await double(400, 280); assert.deepEqual([name(state().croppingId), seen()[1]], ['a', 'g'], '组里的图片直接裁剪') })
})

test('双击线条、书签或空处在那里写字：在画框里归画框，在组里归组，出了组就离开', async () => {
  const typed = async ({ f, calm, state }) => { const { id } = state().textEditing, content = doc('New'); f.interaction.editText({ type: 'update', content }); await calm(); return f.shapes().find(shape => shape.id === id) }
  for (const [what, command, point] of [['线条', line('a', 300, 300), [360, 300]], ['线条端点', line('a', 300, 300), [300, 300]], ['书签', card, [450, 300]]]) for (const chosen of [false, true]) await board([command], async b => {
    if (chosen) b.f.interaction.select('all'); await b.double(...point); const made = await typed(b); assert.deepEqual([made.type, made.parentId, b.shape('a').type], ['text', 'page:page', command.shapeType || 'bookmark'], `${what} ${chosen}`)
  })
  const parts = [geo('a', 300, 200, 120, 100), geo('b', 700, 200, 120, 100), group('g', 'a', 'b'), frame('f', 300, 420, 300, 200)]
  await board(parts, async b => {
    await b.click(360, 250); await b.click(360, 250); assert.deepEqual(b.seen(), [['a'], 'g'])
    b.f.wait(); b.f.interaction.editText({ type: 'begin', id: 'shape:a' }); await b.calm()
    await b.double(560, 250); assert.equal(b.state().textEditing?.kind, 'text'); assert.equal((await typed(b)).parentId, 'page:page', '点空处先离开组')
    await b.click(360, 250); await b.click(360, 250); await b.double(450, 520); const made = await typed(b); assert.deepEqual([made.parentId, b.seen()[1]], ['shape:f', 'page:page'], '画框里')
  })
  await board([frame('f', 250, 250, 400, 100), line('a', 300, 300), geo('b', 700, 200, 120, 100), group('g', 'a', 'b')], async b => { await b.click(760, 250); await b.click(760, 250); assert.equal(b.seen()[1], 'g'); await b.double(400, 300); const made = await typed(b); assert.deepEqual([made.parentId, b.seen()[1]], ['shape:f', 'page:page'], '组里的线条下面是画框') })
  await board([geo('a', 300, 200)], async ({ f, double, editing, state }) => { await double(800, 600, { shiftKey: true }); assert.equal(state().textEditing?.kind, 'text', 'Shift 双击空处照样写字'); await f.interaction.editText({ type: 'cancel' }) })
  await board([geo('a', 300, 200)], async ({ double, state, shapes }) => { await double(800, 600); assert.deepEqual([state().textEditing ?? null, shapes().length], [null, 1], '没有文字工具就不新建'); await double(400, 280); assert.equal(name(state().textEditing?.id), 'a') }, { toolIds: ['select', 'hand'] })
  await board([line('a', 300, 300), geo('b', 700, 200, 120, 100), group('g', 'a', 'b')], async b => { await b.click(760, 250); await b.click(760, 250); await b.double(400, 300); const made = await typed(b); assert.deepEqual([made.parentId, b.seen()[1]], ['shape:g', 'g'], '组里的线条上') })
})

test('双击选中对象的手柄打开它并全选：图片裁剪，网页互动；几个、组、画框的角不打开', async () => {
  for (const point of [[300, 200], [500, 360], [500, 280], [400, 200], [511, 371], [289, 189]]) await board([geo('a', 300, 200)], async ({ f, double, editing, state, commits }) => { f.interaction.select('all'); await double(...point); assert.deepEqual([editing(), state().textEditing?.pointer, commits.length], ['a', null, 0], String(point)) })
  await board([create('a', 'image', 300, 200, { w: 200, h: 160 })], async ({ f, double, state }) => { f.interaction.select('all'); await double(500, 280); assert.equal(name(state().croppingId), 'a') })
  await board([create('a', 'embed', 300, 200, { w: 300, h: 200, url: 'https://www.youtube.com/watch?v=abcdefghijk' })], async ({ f, double, state }) => { f.interaction.select('all'); await double(600, 300); assert.equal(name(state().interactingEmbedId), 'a') })
  await board([geo('a', 300, 200), geo('b', 560, 200)], async ({ f, double, editing }) => { f.interaction.select('all'); await double(760, 280); assert.equal(editing(), null); await f.interaction.runAction('group'); await double(760, 280); assert.equal(editing(), null, '组'); assert.equal(f.shapes().length, 3) })
  await board([geo('a', 300, 200, 200, 160, { geo: 'check-box' })], async ({ f, double, editing, shape, session, commits }) => { f.interaction.select('all'); await double(500, 280, { altKey: true }); assert.deepEqual([editing(), shape('a').props.geo, commits.length], [null, 'rectangle', 1], 'Alt 双击手柄互换'); await session.undo(); assert.equal(shape('a').props.geo, 'check-box') })
  for (const [point, expected] of [[[300, 350], 'a'], [[600, 350], 'a'], [[450, 250], 'a'], [[300, 250], null], [[600, 450], null]]) await board([frame('a', 300, 250)], async ({ f, double, editing, shape, commits }) => { f.interaction.select('all'); await double(...point); assert.deepEqual([editing(), shape('a').props.w, commits.length], [expected, 300, 0], `空画框 ${point}`) })
  await board([frame('a', 300, 250), geo('k', 50, 50, 100, 80, {}, { parentId: 'shape:a' })], async ({ f, double, editing, shape }) => { f.interaction.select('all'); await double(600, 350); assert.equal(editing(), null); assert.ok(shape('a').props.w < 300, '有内容的画框适配内容') })
})

test('按住箭头上的字拖，字沿箭头走：没选中、选中、和别的一起、在组里都一样；一步撤销，Esc 还原', async () => {
  for (const [what, extra, before, focus] of [['没选中', [], [], 'page:page'], ['选中', [], ['a'], 'page:page'], ['和别的一起', [geo('b', 860, 200)], ['a', 'b'], 'page:page'], ['组没选中', [geo('b', 860, 200), group('g', 'a', 'b')], [], 'g'], ['组选中', [geo('b', 860, 200), group('g', 'a', 'b')], ['g'], 'g'], ['两层组', [geo('b', 860, 200), group('g', 'a', 'b'), geo('c', 860, 400), group('o', 'g', 'c')], ['o'], 'g']]) for (const held of [{}, { shiftKey: true }, { altKey: true }]) await board([arrow('a', 300, 300, 400), ...extra], async ({ f, state, seen, press, drag, pointer, shape, now, commits, key, editing }) => {
    if (before.length) f.interaction.select('all'); assert.deepEqual(seen()[0], before, what)
    press(484, 305, held); drag(488, 305, held); assert.equal(state().mode, 'pointing'); drag(544, 305, held); assert.deepEqual([state().mode, state().handleCursor, ...seen()], ['dragging', 'grabbing', ['a'], focus], what); assert.ok(Math.abs(now('a').props.labelPosition - .65) < 1e-9, `${what} ${now('a').props.labelPosition}`); assert.equal(now('a').x, shape('a').x)
    key('Escape'); await pointer('up', 544, 305, held); assert.deepEqual([now('a').props.labelPosition, commits.length, editing()], [.5, 0, null])
    press(484, 305, held); drag(524, 305, held); drag(544, 305, held); await pointer('up', 544, 305, held); assert.deepEqual([Math.round(shape('a').props.labelPosition * 1e6) / 1e6, commits.length, seen()[0], editing(), state().handleCursor], [.65, 1, ['a'], null, null]); await f.session.undo(); assert.equal(now('a').props.labelPosition, .5)
  })
  await board([arrow('a', 300, 300, 400)], async ({ press, pointer, shape, commits }) => { press(484, 305); await pointer('up', 544, 305); assert.deepEqual([Math.round(shape('a').props.labelPosition * 1e6) / 1e6, commits.length], [.65, 1], '最后一个位置只在松手时带来') })
})

test('没有字的箭头、被盖住的字、锁定的箭头、点在字旁边，都不拖字', async () => {
  for (const [what, commands, point] of [['没有字', [arrow('a', 300, 300, 400, 0, { richText: doc('') })], [500, 300]], ['字旁边', [arrow('a', 300, 300, 400)], [420, 300]], ['被盖住', [arrow('a', 300, 300, 400), geo('b', 450, 250, 100, 100)], [500, 305]], ['锁定', [arrow('a', 300, 300, 400), { type: 'update', id: 'shape:a', changes: { isLocked: true } }], [500, 305]]]) await board(commands, async ({ press, drag, now, key, pointer }) => { press(...point); drag(point[0] + 60, point[1]); assert.equal(now('a').props.labelPosition ?? .5, .5, what); key('Escape'); await pointer('up', point[0] + 60, point[1]) })
})

test('字离箭头中间不到 10 个屏幕像素就回到正中，两端到头为止', async () => {
  for (const [what, shape, z, at, dir, unit] of [['直', arrow('a', 300, 300, 400, 0, { labelPosition: .25 }), 1, [400, 300], [1, 0], 400], ['长', arrow('a', 100, 300, 800, 0, { labelPosition: .25 }), 1, [300, 300], [1, 0], 800], ['放大', arrow('a', 100, 200, 400, 0, { labelPosition: .25 }), 2, [200, 200], [1, 0], 400], ['缩小', arrow('a', 100, 300, 400, 0, { labelPosition: .25 }), .5, [200, 300], [1, 0], 400]]) await board([shape], async ({ press, drag, now, key, pointer }) => {
    const middle = [(at[0] + dir[0] * unit / 4) * z, at[1] * z]; press(at[0] * z, at[1] * z); drag(at[0] * z + 6, at[1] * z)
    for (const [d, snapped] of [[-10.01, false], [-9.99, true], [0, true], [9.99, true], [10.01, false]]) { drag(middle[0] + d, middle[1]); const value = now('a').props.labelPosition; assert.equal(value === .5, snapped, `${what} ${d}：${value}`); if (!snapped) assert.ok(Math.abs(value - .5 - d / z / unit) < 1e-9, `${what} ${d}：${value}`) }
    drag(middle[0] + 5000, middle[1]); assert.equal(now('a').props.labelPosition, 1); drag(middle[0] - 5000, middle[1]); assert.equal(now('a').props.labelPosition, 0); key('Escape'); await pointer('up', 0, 0)
  }, { camera: { x: 0, y: 0, z } })
  for (const kind of [{ kind: 'arc', bend: 100 }, { kind: 'elbow' }]) await board([arrow('a', 300, 300, 400, kind.kind === 'elbow' ? 160 : 0, { ...kind, labelPosition: .4 })], async ({ session, press, drag, now, key, pointer }) => {
    const records = createConnectionContext(session.store.allRecords()), { label, path } = getConnectionGeometry(now('a'), records), mid = getConnectionGeometry({ ...now('a'), props: { ...now('a').props, labelPosition: .5 } }, records).label.center
    press(300 + label.center.x, 300 + label.center.y); drag(300 + mid.x + 5, 300 + mid.y + 5); assert.equal(now('a').props.labelPosition, .5, JSON.stringify(kind)); drag(300 + label.center.x + 1, 300 + label.center.y); assert.ok(now('a').props.labelPosition < .5 - 10 / path.length); key('Escape'); await pointer('up', 0, 0)
  })
})

test('字的范围：图形、便签、文字、箭头；没写字的也有地方，别的没有', () => {
  const on = (type, props, points) => { const shape = { id: 'shape:a', type, x: 0, y: 0, props }; for (const [x, y, expected] of points) assert.equal(pointOnWords(shape, { x, y }, createConnectionContext([shape])), expected, `${type} ${x},${y} ${JSON.stringify(props)}`) }
  const label = { geo: 'rectangle', w: 300, h: 240, size: 'm', font: 'draw', dash: 'draw', fill: 'solid', align: 'middle', verticalAlign: 'middle', growY: 0, scale: 1, richText: doc('') }
  on('geo', label, [[100, 120, true], [99.9, 120, false], [200, 120, true], [200.1, 120, false], [150, 89.2, true], [150, 89.1, false], [150, 150.8, true], [150, 150.9, false]]); on('geo', { ...label, w: 60, h: 60 }, [[15, 30, true], [14.9, 30, false], [30, 45, true], [30, 45.1, false]])
  on('geo', { ...label, align: 'start', verticalAlign: 'start' }, [[0, 0, true], [100, 61, true], [101, 10, false], [10, 62, false]])
  const note = { size: 'm', font: 'draw', align: 'middle', verticalAlign: 'middle', growY: 0, scale: 1, fontSizeAdjustment: null, richText: doc('') }, wide = getShapeTextLayout({ id: 'shape:a', type: 'note', props: { ...note, richText: doc('Note') } }).wordsWidth / 2 + 16
  on('note', note, [[50, 100, true], [49.9, 100, false], [150, 100, true], [150.1, 100, false], [100, 69.2, true], [100, 69.1, false], [100, 130.8, true], [100, 130.9, false]])
  on('note', { ...note, richText: doc('Note') }, [[100 - wide + .01, 100, true], [100 - wide - .01, 100, false], [100 + wide - .01, 100, true], [100 + wide + .01, 100, false]]); assert.ok(Math.abs(wide - 42.885) < .01, String(wide))
  on('note', { ...note, scale: 2 }, [[100, 200, true], [99, 200, false], [300, 200, true], [301, 200, false], [200, 139, true], [200, 138, false]])
  for (const [align, inside, outside] of [['start', 99, 101], ['start-legacy', 99, 101], ['end', 101, 99], ['end-legacy', 101, 99]]) on('note', { ...note, align }, [[inside, 100, true], [outside, 100, false]])
  on('note', { ...note, verticalAlign: 'start' }, [[100, 0, true], [100, 61, true], [100, 62, false]]); on('note', { ...note, verticalAlign: 'end' }, [[100, 139, true], [100, 138, false], [100, 200, true], [100, 201, false]])
  const words = { richText: doc('Plenty words'), size: 'm', font: 'draw', autoSize: true, w: 8, scale: 1, textAlign: 'start' }, { w, h } = textLayout(words); on('text', words, [[0, 0, true], [w, h, true], [w + .1, 5, false], [5, h + .1, false], [-.1, 5, false], [5, -.1, false]])
  const arrowProps = { kind: 'arc', start: { x: 0, y: 0 }, end: { x: 400, y: 0 }, bend: 0, labelPosition: .5, size: 'm', font: 'draw', scale: 1, elbowMidPoint: .5, richText: doc('Lab'), arrowheadStart: 'none', arrowheadEnd: 'arrow', dash: 'draw', fill: 'none' }
  on('arrow', arrowProps, [[200, 0, true], [100, 0, false]]); on('arrow', { ...arrowProps, richText: doc('') }, [[200, 0, false]])
  for (const type of ['image', 'video', 'embed', 'bookmark']) on(type, { w: 200, h: 160 }, [[100, 80, false]]); on('frame', { w: 200, h: 160, name: 'a' }, [[100, 80, false]]); on('group', {}, [[0, 0, false]])
})

test('一两个字母的画框名字按 32 像素宽算，字本身不变；长的照旧', async () => {
  for (const [text, reach] of [['a', 25], ['abc', 26], ['A frame name', 89]]) for (const z of [.5, 1, 2]) await board([{ ...frame('a', 300, 300, 400, 200), props: { w: 400, h: 200, name: text } }], async ({ f, click, editing, calm, hover }) => {
    const at = d => [300 * z + d, 300 * z - 14]
    assert.deepEqual([hover(...at(reach + 8)), hover(...at(reach + 8.5))], ['a', null], `${text} ${z}`); f.interaction.select('all')
    await click(...at(reach)); assert.equal(editing(), 'a', `${text} ${z} 里面`); await calm(); await click(...at(reach + .5)); assert.equal(editing(), null, `${text} ${z} 外面`)
    for (const [dx, dy, expected] of [[-7, 0, 'a'], [-7.5, 0, null], [0, -14, 'a'], [0, -14.5, null]]) { f.interaction.select('clear'); f.interaction.select('all'); await click(300 * z + dx, 300 * z - 14 + dy); assert.equal(editing(), expected, `${text} ${z} ${dx},${dy}`); if (expected) await calm() }
  }, { camera: { x: 0, y: 0, z } })
})
