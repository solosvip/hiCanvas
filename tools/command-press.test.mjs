import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { arrow, board, create, doc, frame, geo, group, line, name } from './words-fixture.mjs'

// Pressing and dragging with Command. Every expectation was read from the isolated
// legacy editor with native input, 2026-12-01 (J06, J22-J27), except where "on
// purpose" says otherwise.
const meta = { metaKey: true }, shift = { metaKey: true, shiftKey: true }, alt = { metaKey: true, altKey: true }
const z = geo('z', 900, 500, 80, 80), solid = geo('a', 300, 200, 200, 160, { richText: doc('Label') }), hollow = geo('a', 300, 200, 200, 160, { fill: 'none' })
const image = create('a', 'image', 300, 200, { w: 200, h: 160 }), note = create('a', 'note', 300, 200, { richText: doc('Note') }), text = create('a', 'text', 300, 250, { richText: doc('Some words'), autoSize: true })
const framed = frame('a', 300, 200, 300, 240), arrowed = arrow('a', 300, 300, 240), lined = line('a', 300, 300), two = [geo('a', 300, 200, 120, 100), geo('b', 460, 200, 120, 100), z], grouped = [...two, group('g', 'a', 'b')]
const spot = ({ type, x, y, props }) => ['line', 'arrow'].includes(type) ? [x + 40, y] : type === 'frame' || props.fill === 'none' ? [x, y + 30] : [x + 10, y + 10]

async function holding(commands, chosen, run, options) {
  await board(commands, async found => {
    const { f, click, press, pointer, seen, state, shape, shapes } = found, choose = async () => {
      f.interaction.select('clear'); f.interaction.select('clear'); f.interaction.select('clear')
      if (chosen === 'in') { await click(310, 210); await click(310, 210) } else if (chosen === 'g') await click(310, 210); else for (const [i, id] of chosen.entries()) await click(...spot(shape(id)), { shiftKey: i > 0 })
    }
    const places = () => JSON.stringify(shapes().map(({ id, x, y, props }) => [id, x, y, props])), ids = () => seen()[0], mode = () => state().mode
    const tap = async (point, extra) => { f.wait(); f.pointer('move', ...point, { buttons: 0, ...extra }); f.pointer('down', ...point, extra); const pressed = ids(); await pointer('up', ...point, extra); return [pressed, ids()] }
    const pull = async (point, extra) => { f.wait(); f.pointer('move', ...point, { buttons: 0, ...extra }); f.pointer('down', ...point, extra); f.pointer('move', point[0] + 5, point[1] + 4, extra); f.pointer('move', point[0] + 30, point[1] + 20, extra); const seenMode = mode(); await pointer('up', point[0] + 30, point[1] + 20, extra); return [seenMode, ids()] }
    await choose()
    await run({ ...found, choose, places, ids, focus: () => seen()[1], mode, tap, pull })
  }, options)
}

// What, board, selected, place, then with Command: selected while pressed, after a
// click; after a drag, and after one with Shift. A drag never moves anything.
const rows = [
  ['空心的边', [hollow, z], [], [300, 280], [], ['a'], [], []],
  ['空心的边，选着别的', [hollow, z], ['z'], [300, 280], ['z'], ['z', 'a'], [], ['z']],
  ['空心里面，选着', [hollow, z], ['a'], [340, 240], ['a'], [], [], ['a']],
  ['空心里面，选着别的', [hollow, z], ['z'], [340, 240], ['z'], ['z'], [], ['z']],
  ['空心放字的地方', [hollow, z], [], [400, 280], [], ['a'], [], []],
  ['空心放字的地方，选着', [hollow, z], ['a'], [400, 280], ['a'], [], [], ['a']],
  ['空心放字的地方，选着别的', [hollow, z], ['z'], [400, 280], ['z'], ['z', 'a'], [], ['z']],
  ['实心', [solid, z], [], [340, 240], [], ['a'], [], []],
  ['实心，选着', [solid, z], ['a'], [340, 240], ['a'], [], [], ['a']],
  ['选着的，在字上', [solid, z], ['a'], [400, 280], ['a'], [], [], ['a']],
  ['选着两个', [solid, z], ['a', 'z'], [340, 240], ['a', 'z'], ['z'], [], ['a', 'z']],
  ['空白', [solid, z], ['a'], [700, 600], ['a'], ['a'], [], ['a']],
  ['盖在选着的上面', [solid, geo('b', 320, 220, 100, 100), z], ['a'], [340, 240], ['a'], ['a', 'b'], [], ['a']],
  ['文字', [text, z], [], [320, 265], [], ['a'], [], []],
  ['文字，选着', [text, z], ['a'], [320, 265], ['a'], [], [], ['a']],
  ['便签', [note, z], [], [320, 220], [], ['a'], [], []],
  ['便签，选着', [note, z], ['a'], [320, 220], ['a'], [], [], ['a']],
  ['图片', [image, z], [], [400, 280], [], ['a'], [], []],
  ['图片，选着', [image, z], ['a'], [400, 280], ['a'], [], [], ['a']],
  ['线条', [lined, z], [], [360, 300], [], ['a'], [], []],
  ['线条，选着', [lined, z], ['a'], [360, 300], ['a'], [], [], ['a']],
  ['箭头', [arrowed, z], [], [350, 300], [], ['a'], [], []],
  ['箭头，选着', [arrowed, z], ['a'], [350, 300], ['a'], [], [], ['a']],
  ['箭头的字', [arrowed, z], [], [410, 302], [], ['a'], [], ['a']],
  ['箭头的字，选着', [arrowed, z], ['a'], [410, 302], ['a'], ['a'], [], ['a']],
  ['画框名字', [framed, z], [], [305, 186], [], ['a'], [], []],
  ['画框名字，选着', [framed, z], ['a'], [305, 186], ['a'], [], [], ['a']],
  ['画框里面', [framed, z], ['z'], [450, 320], ['z'], ['z'], [], ['z']],
  ['画框里面，选着', [framed, z], ['a'], [450, 320], ['a'], [], [], ['a']],
  ['画框里的东西，选着画框', [framed, geo('k', 40, 60, 120, 100, {}, { parentId: 'shape:a' }), z], ['a'], [400, 310], ['a'], ['k'], [], ['a']],
  ['组', grouped, [], [360, 250], [], ['g'], [], []],
  ['组，选着', grouped, 'g', [360, 250], ['g'], ['a'], [], ['g']],
  ['组里，自己', grouped, 'in', [360, 250], ['a'], [], [], ['a']],
  ['组里，另一个', grouped, 'in', [520, 250], ['a'], ['a', 'b'], [], ['a']],
  ['组里，空白', grouped, 'in', [700, 600], ['a'], ['a'], [], ['a']],
  ['组里，组外的', grouped, 'in', [940, 540], ['a'], ['a', 'z'], [], ['a']],
  ['选着空心和另一个，空心里面', [hollow, geo('b', 560, 200, 120, 160), z], ['a', 'b'], [340, 240], ['a', 'b'], ['b'], [], ['a', 'b']],
  ['选着画框和另一个，画框里面', [frame('a', 300, 200, 200, 160), geo('b', 560, 200, 120, 160), z], ['a', 'b'], [340, 240], ['a', 'b'], ['b'], [], ['a', 'b']],
  ['多选框里的第三个', [geo('a', 300, 200), geo('b', 560, 200, 120, 160), geo('c', 520, 260, 20, 40), z], ['a', 'b'], [530, 280], ['a', 'b'], ['a', 'b', 'c'], [], ['a', 'b']],
]
test('按住 Command 点：按下不变，松手加上或去掉；拖是框选，什么都不移动，加 Shift 保留，加 Option 是涂抹', async () => {
  for (const [what, commands, chosen, point, pressed, clicked, dragged, kept] of rows) {
    await holding(commands, chosen, async ({ tap, places, editing, focus }) => { const before = places(), scope = focus(); assert.deepEqual([...await tap(point, meta), editing(), places() === before], [pressed, clicked, null, true], what); if (clicked.includes('a') && clicked.includes('z')) return; assert.equal(focus(), clicked[0] === 'a' && chosen === 'g' ? 'g' : scope, `${what} 所在的组`) })
    await holding(commands, chosen, async ({ pull, places }) => { const before = places(); assert.deepEqual([await pull(point, meta), places() === before], [['marquee', dragged], true], `${what} 拖`) })
    await holding(commands, chosen, async ({ pull, places }) => { const before = places(); assert.deepEqual([await pull(point, shift), places() === before], [['marquee', kept], true], `${what} Shift 拖`) })
    await holding(commands, chosen, async ({ pull, places }) => { const before = places(); assert.deepEqual([(await pull(point, alt))[0], places() === before], ['scribble', true], `${what} Option 拖`) })
  }
})

test('按住 Command 点、拖锁定的，像在空白上', async () => {
  await holding([solid, z, { type: 'update', id: 'shape:a', changes: { isLocked: true } }], ['z'], async ({ tap, pull, choose }) => { assert.deepEqual(await tap([340, 240], meta), [['z'], ['z']]); assert.deepEqual(await pull([340, 240], meta), ['marquee', []]); await choose(); assert.deepEqual(await pull([340, 240], shift), ['marquee', ['z']]) })
})

test('选着的组、几个的空处：按住 Command 还是移动，加 Option 复制，点一下不变', async () => {
  for (const [what, commands, chosen, left] of [['几个', two, ['a', 'b'], ['a', 'b']], ['组', grouped, 'g', ['g']], ['组里的空心里面', [geo('a', 300, 200, 200, 160, { fill: 'none' }), geo('b', 560, 200, 120, 160), z, group('g', 'a', 'b')], 'hollow', ['g']]]) for (const extra of [meta, shift, alt]) {
    const point = chosen === 'hollow' ? [340, 240] : [440, 250], start = async found => { if (chosen === 'hollow') { found.f.interaction.select('clear'); await found.click(300, 230) } }
    await holding(commands, chosen === 'hollow' ? [] : chosen, async found => { await start(found); assert.deepEqual(await found.tap(point, extra), [left, left], `${what} 点`) })
    await holding(commands, chosen === 'hollow' ? [] : chosen, async found => { await start(found); const count = found.shapes().length, x = found.shape(left[0]).x; const [mode] = await found.pull(point, extra); assert.deepEqual([mode, found.shape(left[0]).x - x, found.shapes().length > count], ['dragging', extra.altKey ? 0 : 30, Boolean(extra.altKey)], `${what} 拖 ${JSON.stringify(extra)}`) })
  }
})

test('按在手柄和旋转的地方：按下就是框选，选择当场放开，松手也是；加 Shift 保留，加 Option 是涂抹', async () => {
  for (const [what, commands, chosen, points, kept] of [['图形', [solid, z], ['a'], [[500, 360], [500, 280], [509, 369]], ['a']], ['文字', [create('a', 'text', 300, 250, { richText: doc('Some'), autoSize: false, w: 100 }), z], ['a'], [[400, 266]], ['a']], ['几个', two, ['a', 'b'], [[580, 300], [580, 250], [589, 309]], ['a', 'b']], ['组', grouped, 'g', [[580, 300], [580, 250], [589, 309]], ['g']], ['转图片', [image, z], ['a'], [[509, 369]], ['a']], ['转画框', [framed, z], ['a'], [[609, 449]], ['a']], ['画框和图形', [frame('a', 300, 200, 200, 160), geo('b', 560, 200, 120, 160), z], ['a', 'b'], [[680, 360]], ['a', 'b']]]) for (const point of points) for (const [extra, mode, left] of [[meta, 'marquee', []], [shift, 'marquee', kept], [alt, 'scribble', null]]) await holding(commands, chosen, async found => {
    const label = `${what} ${point} ${JSON.stringify(extra)}`, before = found.places(), { f } = found
    f.wait(); f.pointer('down', ...point, extra); assert.equal(found.mode(), mode, `${label} 按下`); if (left) assert.deepEqual(found.ids(), left, `${label} 按下`)
    await f.pointer('up', ...point, extra); assert.deepEqual([found.mode(), found.places() === before], ['idle', true], label); if (left) assert.deepEqual(found.ids(), left, `${label} 松手`)
    await found.choose(); const [seen, ids] = await found.pull(point, extra); assert.deepEqual([seen, found.places() === before, f.commits.length], [mode, true, 0], `${label} 拖`); if (left) assert.deepEqual(ids, left, `${label} 拖`)
    if (what !== '组') await found.choose(); else { f.interaction.select('clear'); await found.click(310, 210) }
    f.wait(); f.pointer('down', ...point, extra); f.pointer('move', point[0] + 9, point[1] + 9, extra); f.key('Escape', extra); assert.deepEqual([found.mode(), found.ids()], ['idle', kept], `${label} Escape`); await f.pointer('up', point[0] + 9, point[1] + 9, extra)
  })
})

test('便签的圆点、箭头和线条的点、箭头的字：点一下和平时一样，拖是框选；加 Option 就当没有点', async () => {
  for (const [what, command, points] of [['便签', note, [[500, 300], [300, 300]]], ['箭头', arrow('a', 300, 300, 240, 0, { richText: doc('') }), [[540, 300], [300, 300], [420, 300]]], ['线条', line('a', 300, 300), [[500, 300], [400, 300]]], ['箭头的字', arrowed, [[410, 302]]]]) for (const point of points) {
    await holding([command, z], ['a'], async ({ tap, places, editing, shapes, f }) => {
      const before = places(), ids = await tap(point, meta)
      if (what === '便签') { assert.equal(f.interaction.state.get().textEditing.kind, 'note', `${what} ${point} 点`); assert.notEqual(editing(), 'a'); assert.equal(shapes().length, 2) }
      else assert.deepEqual([ids, places() === before], [[['a'], ['a']], true], `${what} ${point} 点`)
    })
    for (const [extra, left] of [[meta, []], [shift, ['a']]]) await holding([command, z], ['a'], async ({ pull, places, choose, f, press, ids, mode }) => {
      const before = places(); assert.deepEqual([await pull(point, extra), places() === before, f.commits.length, f.session.state.get().isGestureActive], [['marquee', left], true, 0, false], `${what} ${point} 拖`)
      await choose(); press(...point, extra); f.pointer('move', point[0] + 4, point[1], extra); assert.deepEqual([ids(), mode() === 'marquee'], [['a'], false], `${what} ${point} 4 像素`); await f.pointer('up', point[0] + 5, point[1], extra); assert.deepEqual([ids(), mode(), places() === before], [left, 'idle', true], `${what} ${point} 松手才过 4 像素`)
      await choose(); press(...point, extra); f.pointer('move', point[0] + 30, point[1], extra); f.key('Escape', extra); assert.deepEqual([ids(), mode()], [['a'], 'idle'], `${what} ${point} Escape`); await f.pointer('up', point[0] + 30, point[1], extra); assert.equal(places(), before)
    })
    await holding([command, z], ['a'], async ({ tap, pull, places, choose, shapes }) => { const before = places(); assert.deepEqual([await tap(point, alt), shapes().length], [[['a'], []], 2], `${what} ${point} Option 点`); await choose(); assert.deepEqual([(await pull(point, alt))[0], places() === before], ['scribble', true], `${what} ${point} Option 拖`) })
  }
})

test('按住 Command 拖没选中的箭头的字：箭头先选上，再框选；先放开就是拖字', async () => {
  const at = [410, 302], drag = async ({ f }, extra) => { f.pointer('move', 415, 307, extra); f.pointer('move', 440, 320, extra) }
  for (const [chosen, kept] of [[[], ['a']], [['z'], ['z', 'a']], [['z', 'a'], ['z', 'a']]]) {
    for (const [extra, left] of [[meta, []], [shift, kept]]) await holding([arrowed, z], chosen, async found => { const { f } = found; found.press(...at, extra); assert.deepEqual(found.ids(), chosen); await drag(found, extra); assert.deepEqual([found.mode(), found.ids()], ['marquee', left]); f.key('Escape', extra); assert.deepEqual([found.mode(), found.ids()], ['idle', kept], `Escape ${chosen}`) })
    if (chosen.length < 2) await holding([arrowed, z], chosen, async found => { const before = found.places(); found.press(...at, meta); await drag(found, {}); assert.deepEqual([found.mode(), found.ids()], ['dragging', ['a']]); await found.f.pointer('up', 440, 320); assert.notEqual(found.places(), before, '拖了字') })
    await holding([arrowed, z], chosen, async found => { const before = found.places(); found.press(...at); await drag(found, meta); assert.deepEqual([found.mode(), found.ids()], ['marquee', []]); found.f.key('Meta', {}, 'key_up'); await drag(found, {}); assert.equal(found.mode(), 'marquee'); await found.f.pointer('up', 440, 320); assert.equal(found.places(), before, '按下以后才按 Command') })
  }
})

test('按在手柄、点上拖出的框从按下的地方起，放大、挪过也是；一直占着一次手势，什么都不存', async () => {
  for (const [what, command, [x, y]] of [['手柄', solid, [500, 360]], ['便签的圆点', note, [500, 300]], ['箭头', arrow('a', 300, 300, 240, 0, { richText: doc('') }), [540, 300]], ['线条', line('a', 300, 300), [500, 300]], ['对象', solid, [340, 240]]]) for (const camera of [{ x: 0, y: 0, z: 1 }, { x: 60, y: -30, z: 1.5 }]) await holding([command, z], ['a'], async found => {
    const { f, state } = found; f.interaction.setCamera(camera); f.wait(); const from = [(x + camera.x) * camera.z, (y + camera.y) * camera.z]
    f.pointer('down', ...from, meta); f.pointer('move', from[0] + 30, from[1] + 45, meta); const { x: left, y: top, w, h } = state().marquee
    assert.deepEqual([left, top, w, h].map(v => Math.round(v * 100) / 100), [x, y, Math.round(3000 / camera.z) / 100, Math.round(4500 / camera.z) / 100], `${what} ${camera.z}`); assert.equal(f.session.state.get().isGestureActive, true, what)
    await f.pointer('up', from[0] + 30, from[1] + 45, meta); assert.deepEqual([f.session.state.get().isGestureActive, f.commits.length, state().marquee], [false, 0, null], what)
  })
})

// Legacy N09 (#292): with Option a press on the dot of a note is one on the note.
test('没按 Command：按着 Option 拖箭头的端点是复制整条（N21），便签的圆点算便签本身，拖圆点长出一张；裁剪中右键照旧', async () => {
  const held = { altKey: true }
  await holding([arrow('a', 300, 300, 240, 0, { richText: doc('') }), z], ['a'], async found => { await found.pull([540, 300], held); const { x, props } = found.shape('a'), [copy] = found.shapes().filter(shape => !['shape:a', 'shape:z'].includes(shape.id)); assert.deepEqual([found.shapes().length, x, props.end.x, copy.x, copy.y], [3, 300, 240, 330, 320], 'Option 拖端点') })
  await holding([note, z], ['a'], async found => { await found.tap([500, 300], held); assert.deepEqual([found.state().textEditing, found.shapes().length], [null, 2], 'Option 点圆点') })
  await holding([note, z], ['a'], async found => { const before = found.places(); found.press(500, 300); found.f.pointer('move', 530, 320); assert.equal(found.mode(), 'dragging', '拖着圆点'); await found.f.pointer('up', 530, 320); assert.deepEqual([found.places() === before, found.state().textEditing.kind, found.state().textEditing.id === 'shape:a'], [true, 'note', false], '拖圆点写新的一张') })
  await holding([note, z], ['a'], async found => { found.press(500, 300, meta); found.f.key('Shift', shift); found.f.key('Shift', meta, 'key_up'); found.f.pointer('move', 530, 320, meta); assert.equal(found.mode(), 'marquee', '按着圆点再按别的键'); await found.f.pointer('up', 530, 320, meta) })
  await holding([note, z], ['a'], async found => { found.press(500, 300, meta); found.f.pointer('move', 540, 300, { ...meta, pointerId: 7 }); assert.notEqual(found.mode(), 'marquee', '别的指针'); await found.f.pointer('up', 500, 300, meta) })
  await holding([image, z], ['a'], async found => { found.f.interaction.cropImage({ type: 'start' }); found.f.wait(); found.f.pointer('down', 400, 280, { ...meta, button: 2, buttons: 2 }); assert.equal(name(found.state().croppingId), 'a'); await found.f.pointer('up', 400, 280, { ...meta, button: 2 }) })
  await holding([image, z], ['a'], async found => { found.f.interaction.cropImage({ type: 'start' }); found.f.wait(); found.f.pointer('down', 400, 280); found.f.pointer('move', 410, 280); found.f.pointer('down', 700, 640, { ...meta, pointerId: 7 }); assert.equal(name(found.state().croppingId), 'a', '正在裁的时候'); await found.f.pointer('up', 410, 280) })
})

test('涂抹的痕迹会变短，框选没有要继续画的', async () => {
  await holding([solid, z], [], async ({ f, press, state }) => {
    press(600, 600, alt); f.pointer('move', 640, 600, alt); f.pointer('move', 700, 600, alt); assert.deepEqual([state().scribble.points.length, state().needsFrame], [3, true])
    f.wait(2000); f.interaction.dispatch({ type: 'frame', time: 1e6 }); assert.deepEqual([state().scribble.points.length, state().needsFrame], [1, false]); f.interaction.dispatch({ type: 'pointer_cancel', time: 1e6 + 1, point: { x: 700, y: 600 }, pointerId: 1, pointerType: 'mouse', button: 0, buttons: 0 })
  })
  await holding([solid, z], [], async ({ f, state }) => { f.wait(2000); f.interaction.dispatch({ type: 'frame', time: 1e6 }); assert.equal(state().scribble, null, '没有手势') })
  await holding([solid, z], [], async ({ f, press, state, mode }) => { press(600, 600); f.pointer('move', 640, 640); f.interaction.dispatch({ type: 'frame', time: 1e6 }); assert.deepEqual([mode(), state().needsFrame, state().scribble ?? null], ['marquee', false, null]); f.interaction.dispatch({ type: 'pointer_cancel', time: 1e6 + 1, point: { x: 640, y: 640 }, pointerId: 1, pointerType: 'mouse', button: 0, buttons: 0 }) })
})

test('松手看松手时的键：放开 Command、Shift 再松手，点在选着的字上照样写字；组里的空白按着就留在组里', async () => {
  for (const [downs, ups, editing, left] of [[meta, {}, 'a', ['a']], [{ shiftKey: true }, {}, 'a', ['a']], [{}, meta, null, []], [{}, { shiftKey: true }, null, []]]) await holding([solid, z], ['a'], async found => { found.f.wait(); found.f.pointer('down', 400, 280, downs); await found.f.pointer('up', 400, 280, ups); assert.deepEqual([found.editing(), found.ids()], [editing, left]) })
  for (const [downs, ups, ids, focus] of [[meta, meta, ['a'], 'g'], [{ shiftKey: true }, { shiftKey: true }, ['a'], 'g'], [meta, {}, [], 'page:page'], [{ shiftKey: true }, {}, [], 'page:page'], [{}, meta, [], 'g'], [{}, { shiftKey: true }, [], 'g'], [{}, {}, [], 'page:page']]) await holding(grouped, 'in', async found => { found.f.wait(); found.f.pointer('down', 700, 640, downs); await found.f.pointer('up', 700, 640, ups); assert.deepEqual([found.ids(), found.focus()], [ids, focus], `${JSON.stringify(downs)} ${JSON.stringify(ups)}`) })
  for (const [point, left, focus] of [[[940, 540], ['z'], 'page:page'], [[520, 250], ['b'], 'g']]) await holding(grouped, 'in', async found => { found.f.wait(); found.f.pointer('down', ...point, meta); assert.deepEqual([found.ids(), found.focus()], [['a'], 'g']); await found.f.pointer('up', ...point); assert.deepEqual([found.ids(), found.focus()], [left, focus]) })
  await holding(grouped, 'in', async found => { found.press(420, 300, meta); found.f.pointer('move', 450, 320, meta); found.f.pointer('move', 600, 190, meta); assert.deepEqual([found.ids(), found.focus()], [['b'], 'g'], '从成员的手柄框到的也是成员'); await found.f.pointer('up', 600, 190, meta) })
  // Escape after a box from an object outside: still in the group.
  await holding(grouped, 'in', async found => { found.press(940, 540, meta); found.f.pointer('move', 980, 580, meta); assert.equal(found.focus(), 'g'); found.f.key('Escape', meta); assert.deepEqual([found.ids(), found.focus()], [['a'], 'g']) })
  for (const [extra, mode] of [[meta, 'marquee'], [alt, 'scribble']]) await holding(grouped, 'in', async found => { found.press(340, 240, extra); found.f.pointer('move', 345, 320, extra); found.f.pointer('move', 600, 320, extra); found.f.pointer('move', 600, 190, extra); found.f.pointer('move', 440, 190, extra); assert.deepEqual([found.mode(), found.ids().includes('g')], [mode, false], '框到的是组里的成员'); await found.f.pointer('up', 440, 190, extra) })
})

test('按下那一刻算：按下以后才按 Command 还是移动、缩放、拖端点；按着按下、放开再拖还是框选', async () => {
  const moved = ({ shape }) => [shape('a').x, shape('a').props.w]
  for (const [what, point, extra, expected] of [['对象', [340, 240], {}, [330, 200]], ['手柄', [500, 280], {}, [300, 230]]]) {
    await holding([solid, z], ['a'], async found => { const { f } = found; f.wait(); f.pointer('down', ...point, extra); f.key('Meta', meta); f.pointer('move', point[0] + 30, point[1] + 20, meta); await f.pointer('up', point[0] + 30, point[1] + 20, meta); assert.deepEqual(moved(found).map(Math.round), expected, `${what} 以后按`) })
    await holding([solid, z], ['a'], async found => { const { f } = found, before = found.places(); f.wait(); f.pointer('down', ...point, meta); f.key('Meta', {}, 'key_up'); f.pointer('move', point[0] + 5, point[1] + 5); f.pointer('move', point[0] + 30, point[1] + 20); assert.equal(found.mode(), 'marquee', what); await f.pointer('up', point[0] + 30, point[1] + 20); assert.deepEqual([found.places() === before, found.ids()], [true, ['a']], `${what} 放开再拖`) })
  }
  for (const [what, command, point] of [['箭头', arrow('a', 300, 300, 240, 0, { richText: doc('') }), [540, 300]], ['线条', line('a', 300, 300), [500, 300]]]) {
    await holding([command, z], ['a'], async ({ f, places }) => { const before = places(); f.wait(); f.pointer('down', ...point); f.key('Meta', meta); f.pointer('move', point[0] + 30, point[1] + 20, meta); await f.pointer('up', point[0] + 30, point[1] + 20, meta); assert.notEqual(places(), before, `${what} 以后按`) })
    await holding([command, z], ['a'], async ({ f, places, mode }) => { const before = places(); f.wait(); f.pointer('down', ...point, meta); f.key('Meta', {}, 'key_up'); f.pointer('move', point[0] + 30, point[1] + 20); assert.equal(mode(), 'marquee'); await f.pointer('up', point[0] + 30, point[1] + 20); assert.equal(places(), before, `${what} 放开再拖`) })
  }
})

test('点的时候看松手：按着 Command 或 Shift 按下、松手前放开，是普通的点；松手前才按，选着的就去掉', async () => {
  const commands = [solid, z]
  // Pressed with, released with: what is selected for nothing, a, z and both selected.
  for (const [down, up, ...expected] of [[meta, {}, ['a'], ['a'], ['a'], ['a']], [{}, meta, ['a'], [], ['a'], ['z']], [meta, meta, ['a'], [], ['z', 'a'], ['z']], [{ shiftKey: true }, {}, ['a'], ['a'], ['z', 'a'], ['a']], [{}, { shiftKey: true }, ['a'], [], ['a'], ['z']], [{ shiftKey: true }, { shiftKey: true }, ['a'], [], ['z', 'a'], ['z']], [meta, { shiftKey: true }, ['a'], [], ['z', 'a'], ['z']]])
    for (const [i, chosen] of [[], ['a'], ['z'], ['a', 'z']].entries()) await holding(commands, chosen, async ({ f, ids, editing }) => { f.wait(); f.pointer('down', 340, 240, down); await f.pointer('up', 340, 240, up); assert.deepEqual([ids(), editing()], [expected[i], null], `${JSON.stringify(down)} → ${JSON.stringify(up)}，选着 ${chosen}`) })
  for (const [down, up, expected] of [[meta, {}, []], [{ shiftKey: true }, {}, []], [{}, meta, []], [{}, { shiftKey: true }, []], [meta, meta, ['a']], [{ shiftKey: true }, { shiftKey: true }, ['a']]]) await holding(commands, ['a'], async ({ f, ids }) => { f.wait(); f.pointer('down', 700, 600, down); await f.pointer('up', 700, 600, up); assert.deepEqual(ids(), expected, `空白 ${JSON.stringify(down)} → ${JSON.stringify(up)}`) })
})

test('框选时：Command、Ctrl 按着才要整个圈住，Shift 按着才保留，Option 按着才是涂抹，随时按随时变', async () => {
  const part = [760, 560], whole = [800, 600], far = geo('z', 700, 500, 80, 80), list = [geo('a', 300, 200, 200, 160), far]
  const brushed = (chosen, down, run) => holding(list, chosen, async found => { const { f, ids, mode } = found, shown = () => found.state().marquee; f.wait(); f.pointer('down', 640, 440, down); f.pointer('move', 660, 460, down); const move = (point, extra) => { f.pointer('move', ...point, extra); return ids() }, keys = extra => { f.key('Shift', extra, extra ? 'key_down' : 'key_up'); return ids() }; await run({ move, keys, mode, shown, ids, f }); await f.pointer('up', ...whole); assert.equal(mode(), 'idle') })
  for (const held of [meta, { ctrlKey: true }]) await brushed([], held, async ({ move, keys }) => { assert.deepEqual([move(part, held), keys({}), keys(held), move(whole, held), keys({})], [[], ['z'], [], ['z'], ['z']], JSON.stringify(held)) })
  await brushed([], {}, async ({ move, keys }) => assert.deepEqual([move(part, {}), keys(meta), keys({ ctrlKey: true }), keys({})], [['z'], [], [], ['z']]))
  await brushed(['a'], { shiftKey: true }, async ({ move, keys }) => assert.deepEqual([move(part, { shiftKey: true }), keys({}), keys({ shiftKey: true })], [['a', 'z'], ['z'], ['a', 'z']]))
  await brushed(['a'], {}, async ({ move, keys }) => assert.deepEqual([move(part, {}), keys({ shiftKey: true })], [['z'], ['z']], '按下时已经放开的不回来'))
  await brushed(['z'], { shiftKey: true }, async ({ move, mode }) => assert.deepEqual([move(part, { shiftKey: true }), mode()], [['z'], 'marquee'], '框到的已经选着'))
  for (const [chosen, down, left] of [[['a'], {}, []], [['a'], { shiftKey: true }, ['a']], [['a'], meta, ['a']]]) await brushed(chosen, down, async ({ move, f, ids }) => { move(whole, down); f.key('Escape', down); assert.deepEqual(ids(), left, `Escape 回到按下以后 ${JSON.stringify(down)}`) })
  await brushed(['a'], meta, async ({ move, keys }) => assert.deepEqual([move(whole, meta), keys(shift), keys(meta)], [['z'], ['a', 'z'], ['z']]))
  await brushed([], {}, async ({ move, keys, mode, shown, f }) => {
    move(part, {}); assert.deepEqual([mode(), Boolean(shown())], ['marquee', true]); keys({ altKey: true }); assert.deepEqual([mode(), shown(), f.interaction.state.get().overlays.some(o => o.kind === 'scribble')], ['scribble', null, true])
    keys({}); assert.deepEqual([mode(), Boolean(shown()), f.interaction.state.get().scribble], ['marquee', true, null]); move(whole, {}); assert.deepEqual(shown(), { x: 640, y: 440, w: 160, h: 160 })
  })
  await brushed([], alt, async ({ move, keys, mode }) => { assert.equal(mode(), 'scribble'); assert.deepEqual([move([740, 540], alt), keys(meta), keys({})], [['z'], [], ['z']]); assert.equal(mode(), 'marquee') })
  // The line of Option starts where the pointer is when the key is pressed.
  await brushed([], {}, async ({ move, f }) => { move([600, 600], {}); f.pointer('move', 620, 620, { altKey: true }); assert.deepEqual(f.interaction.state.get().scribble.points, [{ x: 600, y: 600 }, { x: 620, y: 620 }]) })
})

test('裁剪中按住 Command：手柄还是裁剪，图里、图外、别的对象都当没在裁剪', async () => {
  const start = async (point, run) => holding([image, geo('z', 700, 500, 80, 80)], ['a'], async found => { found.f.interaction.cropImage({ type: 'start' }); await run(found) })
  const cropping = found => name(found.state().croppingId) || null
  for (const [what, point, clicked, kept] of [['图里', [400, 280], [], ['a']], ['图外', [700, 640], ['a'], ['a']], ['别的', [740, 540], ['a', 'z'], ['a']]]) {
    await start(point, async found => { assert.deepEqual(await found.tap(point, meta), [['a'], clicked], `${what} 点`); assert.equal(cropping(found), null, what) })
    for (const [extra, left] of [[meta, []], [shift, kept]]) await start(point, async found => { const before = found.places(); assert.deepEqual([await found.pull(point, extra), found.places() === before, cropping(found)], [['marquee', left], true, null], `${what} 拖`) })
  }
  // With Command the handle crops once and the crop ends on release (legacy N31, #301).
  for (const extra of [meta, shift, alt]) {
    await start(null, async found => { found.f.wait(); found.f.pointer('down', 500, 280, extra); found.f.pointer('move', 470, 280, extra); await found.f.pointer('up', 470, 280, extra); assert.deepEqual([cropping(found), found.shape('a').props.w, found.ids()], [null, 170, ['a']]) })
    await holding([image, z], ['a'], async found => { found.f.wait(); found.f.pointer('down', 500, 280, extra); found.f.pointer('move', 470, 280, extra); await found.f.pointer('up', 470, 280, extra); assert.deepEqual([cropping(found), found.shape('a').props.w, found.ids()], [null, 170, ['a']], '没在裁剪') })
  }
  // Without it a press in the picture moves what is seen of it.
  await start(null, async found => { found.f.wait(); found.f.pointer('down', 400, 280); assert.equal(cropping(found), 'a'); await found.f.pointer('up', 400, 280) })
})

test('写字时按住 Command：自己身上、角上、空白像没在写字，另一个对象的字照样打开', async () => {
  const board2 = [geo('a', 300, 200, 200, 160, { richText: doc('Label') }), geo('z', 700, 500, 200, 160, { richText: doc('Other') })]
  const begin = found => { found.f.interaction.editText({ type: 'begin', id: 'shape:a' }); assert.equal(found.editing(), 'a') }
  for (const [what, point, pressed, clicked, kept] of [['自己', [330, 230], ['a'], [], ['a']], ['角', [500, 360], ['a'], [], ['a']], ['空白', [600, 640], ['a'], ['a'], ['a']], ['别的，不在字上', [720, 520], ['a'], ['a', 'z'], ['a']]]) {
    await holding(board2, ['a'], async found => { begin(found); found.f.wait(); await found.f.pointer('down', ...point, meta); assert.deepEqual([found.ids(), found.editing()], [pressed, null], what); await found.f.pointer('up', ...point, meta); assert.deepEqual([found.ids(), found.editing()], [clicked, null], what) })
    for (const [extra, left] of [[meta, []], [shift, kept]]) await holding(board2, ['a'], async found => { begin(found); const before = found.places(); found.f.wait(); await found.f.pointer('down', ...point, extra); found.f.pointer('move', point[0] + 30, point[1] + 20, extra); assert.equal(found.mode(), 'marquee', `${what} 拖`); await found.f.pointer('up', point[0] + 30, point[1] + 20, extra); assert.deepEqual([found.ids(), found.places() === before], [left, true], `${what} 拖`) })
  }
  await holding(board2, ['a'], async found => { begin(found); found.f.wait(); await found.f.pointer('down', 800, 580, meta); await found.f.pointer('up', 800, 580, meta); assert.equal(found.editing(), 'z') })
  await holding(board2, ['a'], async found => { begin(found); found.f.wait(); await found.f.pointer('down', 800, 580, meta); found.f.pointer('move', 830, 600, meta); await found.f.pointer('up', 830, 600, meta); assert.deepEqual([found.shape('z').x, found.editing()], [730, null]) })
})

test('双击等于点两下；链接照样打开；画框手柄还是裁框（有意）', async () => {
  const twice = async ({ f, click }, point) => { await click(...point, meta); await f.click(...point, meta) }
  for (const [what, commands, chosen, point, ids] of [['图形', [solid, z], [], [400, 280], []], ['选着的图形', [solid, z], ['a'], [400, 280], ['a']], ['图片', [image, z], [], [400, 280], []], ['组', grouped, [], [360, 250], ['a']], ['选着的组', grouped, 'g', [360, 250], []], ['手柄', [geo('a', 300, 200, 200, 160), z], ['a'], [500, 280], ['a']]]) await holding(commands, chosen, async found => { await twice(found, point); assert.deepEqual([found.ids(), found.editing(), found.state().croppingId || null, found.shapes().length], [ids, null, null, commands.filter(c => c.type !== 'put').length], what) })
  await holding([z], [], async found => { await twice(found, [400, 280]); assert.deepEqual([found.ids(), found.editing(), found.shapes().length], [[], null, 1], '空白') })
  const opened = [], linked = { richText: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Linked words', marks: [{ type: 'link', attrs: { href: 'https://example.invalid/a' } }] }] }] } }
  for (const [chosen, left] of [[[], ['a']], [['a'], []]]) await holding([geo('a', 300, 200, 200, 160, linked), z], chosen, async found => { opened.length = 0; await found.tap([400, 280], meta); assert.deepEqual([opened.length, found.ids(), found.editing()], [1, left, null]) }, { openLink: url => { opened.push(url); return true } })
  await holding([frame('a', 300, 200, 300, 240), geo('k', 200, 60, 60, 60, {}, { parentId: 'shape:a' }), z], ['a'], async found => { const before = found.shape('k').x; found.f.wait(); found.f.pointer('down', 300, 320, meta); assert.equal(found.mode(), 'pointing'); found.f.pointer('move', 330, 320, meta); await found.f.pointer('up', 330, 320, meta); assert.deepEqual([found.shape('a').x, found.shape('k').x], [330, before - 30]) })
})

test('不是 Mac 的电脑用 Ctrl；Command 在那里不算', async () => {
  const control = { ctrlKey: true }
  await holding([solid, z], ['a'], async found => { assert.deepEqual([await found.pull([340, 240], control), found.shape('a').x], [['marquee', []], 300]); await found.choose(); assert.deepEqual(await found.tap([340, 240], control), [['a'], []]); await found.choose(); assert.deepEqual([(await found.pull([340, 240], meta))[0], found.shape('a').x], ['dragging', 330]) }, { snapModifier: 'control' })
  await holding([image, z], ['a'], async found => { found.f.wait(); found.f.pointer('down', 500, 280, control); found.f.pointer('move', 470, 280, control); await found.f.pointer('up', 470, 280, control); assert.equal(found.shape('a').props.w, 170) }, { snapModifier: 'control' })
  await holding([solid, z], ['a'], async found => { await found.pull([340, 240], control); assert.equal(found.shape('a').x, 330, 'Mac 上的 Control 不是 Command') })
})

test('取消、失焦、保存中：选择还原，什么都不存', async () => {
  for (const stop of [found => found.f.pointer('cancel', 360, 260, meta), found => found.f.interaction.setInputContext({ owner: 'form', isComposing: false })]) await holding([solid, z], ['a'], async found => { const before = found.places(); found.f.wait(); found.f.pointer('down', 340, 240, meta); found.f.pointer('move', 360, 260, meta); assert.equal(found.mode(), 'marquee'); await stop(found); assert.deepEqual([found.mode(), found.ids(), found.places() === before, found.f.commits.length, found.f.session.state.get().isGestureActive], ['idle', ['a'], true, 0, false]) })
})
