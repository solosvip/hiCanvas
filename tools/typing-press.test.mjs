import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createConnectionContext, getConnectionGeometry, getShapeTextLayout, getWordsBox, pointOnLines, pointOnWords } from '../renderer/geometry.js'
import { arrow, board, create, doc, frame, geo, group, name } from './words-fixture.mjs'

// Presses on the board while words are edited. Every expectation was read from the
// isolated legacy editor with native input, 2026-12-01 (J14-J17).
const first = geo('a', 100, 200, 200, 160, { richText: doc('First') }), says = text => ({ richText: doc(text) })
// On a board where `id` is being edited.
const typing = (id, commands, run, options) => board(commands, async b => {
  const begin = () => { b.f.interaction.editText({ type: 'begin', id: `shape:${id}` }); assert.equal(b.editing(), id) }
  const press = async (x, y, extra) => { b.f.wait(); b.pointer('move', x, y, { buttons: 0 }); await b.pointer('down', x, y, extra) }
  const click = async (x, y, extra) => { await press(x, y, extra); await b.pointer('up', x, y, extra) }
  const drag = async (x, y, extra) => { await press(x, y, extra); for (const n of [10, 25, 40]) b.pointer('move', x + n, y + n / 2, extra); const { mode } = b.state(); await b.pointer('up', x + 40, y + 20, extra); return mode }
  begin(); return run({ ...b, begin, press, click, drag })
}, options)
const size = ({ x, y, props: { w, h } }) => [x, y, w, h]

test('编辑中没有手柄：按在角、边、边外、旋转柄上拖是移动对象，点一下只是退出', async () => {
  const shape = geo('a', 300, 200, 300, 160, says('Plenty'))
  for (const [point, moves] of [[[600, 360], true], [[600, 280], true], [[606, 320], true], [[330, 230], true], [[612, 372], false]]) for (const pointerType of ['mouse', 'pen']) {
    await typing('a', [shape], async ({ click, editing, seen, shape, state }) => { await click(...point, { pointerType }); assert.deepEqual([editing(), seen()[0], state().mode, size(shape('a'))], [null, moves ? ['a'] : [], 'idle', [300, 200, 300, 160]], `点 ${point}`) })
    await typing('a', [shape], async ({ drag, editing, shape }) => { const mode = await drag(...point, { pointerType }); assert.deepEqual([mode, editing(), size(shape('a'))], moves ? ['dragging', null, [340, 220, 300, 160]] : ['marquee', null, [300, 200, 300, 160]], `拖 ${point}`) })
  }
  await typing('a', [shape], async ({ drag, shape, f, click }) => { await drag(600, 360); await f.pointer('down', 640, 380); f.pointer('move', 680, 400); await f.pointer('up', 680, 400); assert.deepEqual(size(shape('a')), [340, 220, 340, 180], '下一次按下手柄又在了') })
  await typing('a', [shape], async ({ hover, state }) => { for (const point of [[600, 360], [600, 280], [612, 372]]) { hover(...point); assert.equal(state().handleCursor, null, `光标 ${point}`) } hover(330, 230) })
})

test('存的时候又按了一下：第二下已经有手柄了', async () => {
  let go; const saving = new Promise(resolve => { go = resolve })
  await typing('a', [geo('a', 300, 200, 300, 160, says('Plenty'))], async ({ f, pointer, shape, state }) => {
    f.interaction.editText({ type: 'update', content: doc('Changed') }); f.wait(); const first = pointer('down', 330, 230); pointer('up', 330, 230); f.wait(); pointer('down', 600, 360); pointer('move', 640, 380); go(); await first
    assert.equal(state().mode, 'resizing'); await pointer('up', 640, 380); assert.deepEqual(size(shape('a')), [300, 200, 340, 180])
  }, { beforeCommit: () => saving })
})

test('编辑中停在写好的字上是文字光标，链接上是小手；没写字的、画框名字、锁定的、没在编辑时都不是', async () => {
  const cursor = (b, x, y, extra) => { b.pointer('move', x, y, { buttons: 0, ...extra }); return b.state().handleCursor }
  for (const [what, shape, on, off] of [['图形', geo('b', 500, 200, 300, 160, says('Plenty')), [650, 280], [650, 258]], ['空心', geo('b', 500, 200, 300, 160, { fill: 'none', ...says('Plenty') }), [650, 280], [530, 230]], ['便签', create('b', 'note', 500, 200, says('Plenty')), [600, 300], [600, 270]], ['文字', create('b', 'text', 500, 250, { ...says('Plenty'), autoSize: true }), [540, 266], [540, 300]], ['箭头', arrow('b', 500, 300, 400, 0, says('Plenty')), [700, 300], [560, 300]]]) {
    await typing('a', [first, shape], async b => { assert.deepEqual([cursor(b, ...on), name(b.state().hoveredId)], ['text', 'b'], what); assert.equal(cursor(b, ...off), null, `${what} 外面`); cursor(b, ...on); b.f.interaction.dispatch({ type: 'pointer_leave', time: 1e6 }); assert.equal(b.state().handleCursor, null, `${what} 离开画板`); b.f.wait(1e7); await b.calm(); assert.equal(cursor(b, ...on), null, `${what} 没在编辑`) })
  }
  for (const [what, shape, at] of [['空图形', geo('b', 500, 200, 300, 160), [650, 280]], ['空格', geo('b', 500, 200, 300, 160, says('  ')), [650, 280]], ['空便签', create('b', 'note', 500, 200), [600, 300]], ['画框', frame('b', 500, 250), [505, 236]], ['空白', geo('b', 500, 200), [900, 600]]]) await typing('a', [first, shape], async b => assert.equal(cursor(b, ...at), null, what))
  await typing('a', [first, geo('b', 500, 200, 300, 160, says('Plenty')), { type: 'update', id: 'shape:b', changes: { isLocked: true } }], async b => assert.equal(cursor(b, 650, 280), null, '锁定'))
  await typing('a', [first, geo('b', 500, 200, 300, 160, says('Plenty')), geo('c', 850, 200, 60, 60), group('g', 'b', 'c')], async b => assert.deepEqual([cursor(b, 650, 280), name(b.state().hoveredId), cursor(b, 530, 230)], ['text', 'g', null], '组里的'))
  // The words of a bound arrow are where the arrow is drawn.
  const bind = (id, terminal, to) => ({ type: 'put', record: { id: `binding:${id}`, typeName: 'binding', type: 'arrow', fromId: 'shape:b', toId: to, props: { terminal, normalizedAnchor: { x: .5, y: .5 }, isExact: false, isPrecise: false, snap: 'none' }, meta: {} } })
  await typing('a', [first, geo('c', 500, 500, 100, 100), geo('d', 900, 500, 100, 100), arrow('b', 500, 100, 400, 0, says('Plenty')), bind('s', 'start', 'shape:c'), bind('e', 'end', 'shape:d')], async b => assert.deepEqual([cursor(b, 750, 550), name(b.state().hoveredId), cursor(b, 700, 100)], ['text', 'b', null], '连着的箭头'))
  await typing('a', [first, geo('b', 500, 200, 300, 160, says('Plenty')), geo('c', 600, 240, 100, 80)], async b => assert.equal(cursor(b, 650, 280), null, '盖住的'))
  const link = { richText: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Plenty', marks: [{ type: 'link', attrs: { href: 'https://example.invalid/a' } }] }] }] } }
  const opened = []; await typing('a', [first, geo('b', 500, 200, 300, 160, link)], async b => { assert.equal(cursor(b, 650, 280), 'pointer', '链接'); await b.click(650, 280); assert.deepEqual([opened, b.editing(), b.seen()[0]], [['https://example.invalid/a'], null, ['b']], '点链接只打开') }, { openLink: url => opened.push(url) })
  await typing('a', [first, geo('b', 500, 200, 300, 160, link)], async b => { await b.click(650, 258); assert.deepEqual([opened.length, b.editing()], [1, 'b'], '链接旁边') }, { openLink: url => opened.push(url) })
})

test('编辑中便签没有加号，箭头没有端点和中点，画框名字写着的时候没有边', async () => {
  await typing('a', [create('a', 'note', 300, 200, says('Plenty'))], async ({ click, begin, drag, editing, shapes, shape, seen }) => {
    await click(500, 300); assert.deepEqual([shapes().length, editing(), seen()[0]], [1, null, ['a']], '点加号'); begin(); await drag(500, 300); assert.deepEqual([shapes().length, shape('a').x, shape('a').y], [1, 340, 220], '拖加号')
  })
  for (const [x, y] of [[700, 300], [300, 300], [560, 300]]) await typing('a', [arrow('a', 300, 300, 400, 0, says('Plenty'))], async ({ drag, shape, editing }) => { const mode = await drag(x, y), { x: left, y: top, props } = shape('a'); assert.deepEqual([mode, left, top, props.end, props.bend, editing()], ['dragging', 340, 320, { x: 400, y: 0 }, 0, null], `${x}`) })
  for (const [point, moves] of [[[600, 450], true], [[600, 350], true], [[450, 250], true], [[450, 350], true], [[450, 236], false]]) await typing('a', [frame('a', 300, 250)], async ({ drag, shape, editing }) => { await drag(...point); assert.deepEqual([...size(shape('a')), editing()], moves ? [340, 270, 300, 200, null] : [300, 250, 300, 200, null], String(point)) })
})

test('编辑着一个，点另一个的字就写那一个；点它别处只选中，拖是移动', async () => {
  for (const [what, shape, on, off] of [['图形', geo('b', 500, 200, 300, 160, says('Plenty')), [650, 280], [530, 230]], ['空图形', geo('b', 500, 200, 300, 160), [650, 280], [530, 230]], ['空心', geo('b', 500, 200, 300, 160, { fill: 'none', ...says('Plenty') }), [650, 280], null],
    ['便签', create('b', 'note', 500, 200, says('Plenty')), [600, 300], [520, 220]], ['文字', create('b', 'text', 500, 250, { ...says('Plenty words'), autoSize: true }), [560, 265], null], ['箭头', arrow('b', 500, 300, 400, 0, says('Plenty')), [700, 306], [560, 300]], ['画框', frame('b', 500, 250), [505, 236], null]]) {
    await typing('a', [first, shape], async ({ press, pointer, editing, seen, state, session, click }) => {
      await press(...on); assert.deepEqual([editing(), ...seen()], [null, ['b'], 'page:page'], `${what} 按下`); await pointer('up', ...on); assert.deepEqual([editing(), ...seen(), state().textEditing.pointer, session.state.get().isGestureActive], ['b', ['b'], 'page:page', { x: on[0], y: on[1] }, true], `${what} 点字`)
      if (off) { await click(...off); assert.deepEqual([editing(), seen()[0]], [null, ['b']], `${what} 别处`) }
    })
    await typing('a', [first, shape], async ({ drag, editing, now, seen }) => { const mode = await drag(...on); assert.deepEqual([mode, editing(), seen()[0]], ['dragging', null, ['b']], `${what} 拖`); if (what === '箭头') assert.notEqual(now('b').props.labelPosition, .5); else assert.notEqual(now('b').x, 500, what) })
  }
})

test('点另一个的字：Shift、Cmd、Option 一样，Ctrl 只选中；按下的地方算数；选着的那个不留着', async () => {
  const other = geo('b', 500, 200, 300, 160)
  for (const [extra, expected] of [[{ shiftKey: true }, 'b'], [{ metaKey: true }, 'b'], [{ altKey: true }, 'b'], [{ ctrlKey: true }, null]]) await typing('a', [first, other], async ({ click, editing, seen }) => { await click(650, 280, extra); assert.deepEqual([editing(), seen()[0]], [expected, ['b']], JSON.stringify(extra)) })
  await typing('a', [first, other], async ({ click, editing, seen }) => { await click(530, 230, { shiftKey: true }); assert.deepEqual([editing(), seen()[0]], [null, ['a', 'b']], 'Shift 点它别处是加上') })
  for (const [from, to, expected] of [[602, 598, 'b'], [598, 602, null]]) await typing('a', [first, other], async ({ press, pointer, editing }) => { await press(from, 280); pointer('move', to, 280); await pointer('up', to, 280); assert.equal(editing(), expected, `${from} → ${to}`) })
  await typing('a', [first, other], async ({ press, pointer, editing, seen }) => { await press(650, 280); await pointer('cancel', 650, 280); assert.deepEqual([editing(), seen()[0]], [null, ['b']], '取消') })
})

test('点另一个的字：锁定的不写，盖住的写上面那个，组里的直接写、拖的也是它，没在编辑时照旧只选中', async () => {
  await typing('a', [first, geo('b', 500, 200, 300, 160, says('Plenty')), { type: 'update', id: 'shape:b', changes: { isLocked: true } }], async ({ click, editing, seen }) => { await click(650, 280); assert.deepEqual([editing(), seen()[0]], [null, []]) })
  await typing('a', [first, geo('b', 500, 200, 300, 160), geo('c', 600, 240, 100, 80)], async ({ click, editing }) => { await click(650, 280); assert.equal(editing(), 'c') })
  const nested = [first, geo('b', 500, 200, 300, 160), geo('c', 850, 200, 60, 60), group('in', 'b', 'c'), geo('d', 950, 200, 60, 60), group('out', 'in', 'd')]
  await typing('a', nested, async ({ click, editing, seen, calm, f }) => { await click(650, 280); assert.deepEqual([editing(), ...seen()], ['b', ['b'], 'in']); await calm(); assert.deepEqual(seen(), [['b'], 'in']); f.interaction.editText({ type: 'begin', id: 'shape:b' }); await click(980, 230); assert.deepEqual([editing(), ...seen()], ['d', ['d'], 'out']) })
  await typing('a', nested, async ({ drag, seen, now }) => { await drag(650, 280); assert.deepEqual([...seen(), now('b').x, now('c').x], [['b'], 'in', 40, 350], '里面的坐标是从组算起的') })
  await typing('a', nested, async ({ click, editing, seen }) => { await click(530, 230); assert.deepEqual([editing(), ...seen()], [null, ['out'], 'page:page'], '别处是整组') })
  await board([first, geo('b', 500, 200, 300, 160)], async ({ click, editing, seen }) => { await click(200, 280); await click(650, 280); assert.deepEqual([editing(), seen()[0]], [null, ['b']]) })
})

test('点另一个的字：原来写的先存，两个各自撤销；存不了就不动', async () => {
  const other = geo('b', 500, 200, 300, 160), write = (f, text) => f.interaction.editText({ type: 'update', content: doc(text) })
  await typing('a', [first, other], async ({ f, click, editing, shape, commits, calm, session }) => {
    write(f, 'Changed'); await click(650, 280); assert.deepEqual([editing(), commits.length, shape('a').props.richText], ['b', 1, doc('Changed')]); write(f, 'Second'); await calm()
    assert.equal(commits.length, 2); await session.undo(); assert.deepEqual([shape('a').props.richText, shape('b').props.richText], [doc('Changed'), doc('')]); await session.undo(); assert.deepEqual(shape('a').props.richText, doc('First'))
  })
  await typing('a', [first, other], async ({ f, press, editing, seen }) => { write(f, 'Changed'); await assert.rejects(press(650, 280)); assert.deepEqual([editing(), seen()[0]], ['a', ['a']]) }, { beforeCommit: async () => { throw new Error('存不了') } })
})

test('按在自己的字上又落到画板时，接着写；空白、别的对象照常', async () => {
  await typing('a', [first, geo('b', 500, 200, 300, 160)], async ({ click, editing, seen, begin, drag, state }) => {
    await click(200, 280); assert.deepEqual([editing(), seen()[0]], ['a', ['a']]); await click(800, 600); assert.deepEqual([editing(), seen()[0]], [null, []]); begin(); await click(530, 230); assert.deepEqual([editing(), seen()[0]], [null, ['b']])
    begin(); assert.equal(await drag(700, 500), 'marquee'); assert.equal(state().mode, 'idle')
  })
})

test('字的范围是一个框：和点不点得中一样，箭头没写字就没有，别的没有', () => {
  const label = { geo: 'rectangle', w: 300, h: 240, size: 'm', font: 'draw', dash: 'draw', fill: 'solid', align: 'middle', verticalAlign: 'middle', growY: 0, scale: 1, richText: doc('') }, noted = { size: 'm', font: 'draw', align: 'middle', verticalAlign: 'middle', growY: 0, scale: 2, fontSizeAdjustment: null, richText: doc('') }
  const line = { kind: 'arc', start: { x: 0, y: 0 }, end: { x: 400, y: 0 }, bend: 0, labelPosition: .5, size: 'm', font: 'draw', scale: 1, elbowMidPoint: .5, richText: doc('Lab'), arrowheadStart: 'none', arrowheadEnd: 'arrow', dash: 'draw', fill: 'none' }
  const box = (type, props) => { const shape = { id: 'shape:a', type, x: 0, y: 0, props }, context = createConnectionContext([shape]), found = getWordsBox(shape, context); if (found) for (const [x, y, inside] of [[0, 0, true], [1, 1, true], [-.01, .5, false], [1.01, .5, false], [.5, -.01, false], [.5, 1.01, false]]) assert.equal(pointOnWords(shape, { x: found.x + found.w * x, y: found.y + found.h * y }, context), inside, `${type} ${x},${y}`); return found }
  assert.deepEqual(box('geo', label), { x: 100, y: 89.15625, w: 100, h: 61.6875 })
  const noteBox = box('note', noted); assert.deepEqual([noteBox.x, noteBox.w, Math.round(noteBox.y + noteBox.h / 2)], [100, 200, 200]); assert.ok(Math.abs(noteBox.h - 61.6875 * 2) < .01, String(noteBox.h))
  const arrowShape = { id: 'shape:a', type: 'arrow', x: 0, y: 0, props: line }, { label: { bounds } } = getConnectionGeometry(arrowShape, createConnectionContext([arrowShape])), arrowBox = box('arrow', line)
  for (const [key, off] of [['x', -4.25], ['y', -4.25], ['w', 8.5], ['h', 8.5]]) assert.ok(Math.abs(arrowBox[key] - bounds[key] - off) < 1e-9, key)
  assert.equal(box('arrow', { ...line, richText: doc('') }), null); const words = { ...says('Plenty'), size: 'm', font: 'draw', autoSize: true, w: 8, scale: 1, textAlign: 'start' }, layout = getShapeTextLayout({ id: 'shape:a', type: 'text', props: words }); assert.deepEqual(box('text', words), { x: 0, y: 0, w: layout.w, h: layout.h })
  for (const type of ['image', 'video', 'embed', 'bookmark', 'frame', 'draw', 'group']) assert.equal(box(type, { w: 100, h: 80, name: 'a' }), null, type)
})

test('写好的字的范围：标签是从最左的字到最右的字、第一行到最后一行，文字对象是整个', () => {
  const label = { geo: 'rectangle', w: 300, h: 240, size: 'm', font: 'draw', dash: 'draw', fill: 'solid', align: 'middle', verticalAlign: 'middle', growY: 0, scale: 2, richText: { type: 'doc', content: [...doc('ab').content, ...doc('Plenty').content] } }
  // A label of a shape is laid out from its own corner, a note's from the note's.
  for (const [type, props, times] of [['geo', label, 1], ['note', { size: 'm', font: 'draw', align: 'middle', verticalAlign: 'middle', growY: 0, scale: 2, fontSizeAdjustment: null, richText: label.richText }, 2]]) {
    const shape = { id: 'shape:a', type, x: 0, y: 0, props }, { lines, x, y } = getShapeTextLayout(shape), [short, long] = lines, from = type === 'geo' ? { x, y } : { x: 0, y: 0 }
    assert.deepEqual([lines.length, short.left > long.left], [2, true]); const middle = long.left + long.width / 2, bottom = long.top + long.height
    for (const [px, py, expected] of [[middle, short.top + 1, true], [long.left + .1, short.top + 1, true], [long.left - .1, short.top + 1, false], [long.left + long.width - .1, short.top + 1, true], [long.left + long.width + .1, short.top + 1, false], [middle, short.top + .1, true], [middle, short.top - .1, false], [middle, bottom - .1, true], [middle, bottom + .1, false]]) assert.equal(pointOnLines(shape, { x: (from.x + px) * times, y: (from.y + py) * times }, null), expected, `${type} ${px},${py}`)
  }
  const words = { id: 'shape:a', type: 'text', x: 0, y: 0, props: { ...says('ab'), size: 'm', font: 'draw', autoSize: false, w: 200, scale: 1, textAlign: 'start' } }, { h } = getWordsBox(words); for (const [px, py, expected] of [[199, 5, true], [201, 5, false], [100, h - .1, true], [100, h + .1, false]]) assert.equal(pointOnLines(words, { x: px, y: py }), expected, `文字 ${px},${py}`)
  for (const type of ['image', 'frame', 'draw', 'group']) assert.equal(pointOnLines({ id: 'shape:a', type, x: 0, y: 0, props: { w: 100, h: 80, name: 'a' } }, { x: 10, y: 10 }), false, type)
})
