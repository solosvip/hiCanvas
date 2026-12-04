import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { b64Vecs, toRichText } from '@tldraw/tlschema'
import { creationFixture } from './creation-test-fixture.mjs'
import { getConnectionGeometry, getShapeHit, pointInShape } from '../renderer/geometry.js'

// Every expectation here was read from the isolated legacy editor with native
// input, 2026-11-30 (D28, H01-H11), except where "on purpose" says otherwise.
const create = (id, shapeType, x, y, props = {}, extra = {}) => ({ type: 'create_shape', id: `shape:${id}`, shapeType, x, y, props, ...extra })
const solid = (id, x, y, w = 100, h = 80, extra) => create(id, 'geo', x, y, { w, h, fill: 'solid' }, extra)
const hollow = (id, x, y, w = 100, h = 80, props, extra) => create(id, 'geo', x, y, { w, h, fill: 'none', ...props }, extra)
const frame = (id, x, y, w = 300, h = 200, extra) => create(id, 'frame', x, y, { w, h, name: id }, extra)
// Straight: one piece per side, as Shift-drawing records it (legacy draws a straight piece
// from its first point to its second only, #378).
const encode = points => b64Vecs.encodePoints(points.map(([x, y]) => ({ x, y, z: .5 })))
const path = (points, type = 'straight') => type === 'straight' && points.length > 2
  ? points.slice(1).map((p, i) => ({ type, path: encode([points[i], p]) })) : [{ type, path: encode(points) }]
let last = 0
const put = (id, type, x, y, props) => ({ type: 'put', record: { id: `shape:${id}`, typeName: 'shape', type, parentId: 'page:page', index: `a${++last + 100}V`, x, y, rotation: 0, isLocked: false, opacity: 1, meta: {}, props } })
const ink = (id, type, x, y, points, props) => put(id, type, x, y, { color: 'black', size: 'm', segments: path(points), isComplete: true, isPen: false, scale: 1, scaleX: 1, scaleY: 1, ...(type === 'draw' && { dash: 'solid', fill: 'none', isClosed: false }), ...props })
const line = (id, x, y, dx, dy, size = 'm') => put(id, 'line', x, y, { color: 'black', dash: 'solid', size, spline: 'line', scale: 1, points: { a1: { id: 'a1', index: 'a1', x: 0, y: 0 }, a2: { id: 'a2', index: 'a2', x: dx, y: dy } } })
const name = id => id && id.replace('shape:', '')

async function board(commands, run, options = {}) {
  const f = await creationFixture({ commands, ...options })
  let time = 0
  const state = () => f.interaction.state.get(), selected = () => state().selectedIds.map(name)
  // Far apart in time: never taken for a double click.
  const pointer = (type, x, y, extra = {}) => f.pointer(type, x, y, { time: ++time, ...extra }), key = (name, extra = {}) => f.key(name, { time: ++time, ...extra })
  const at = (type, [x, y], extra) => { time += 1000; return pointer(type, x, y, extra) }
  const clear = () => { while (selected().length) f.interaction.select('clear') }
  // On its own: from nothing selected, and given up again.
  const press = async (point, extra) => { clear(); at('down', point, extra); const result = selected(); key('Escape'); await pointer('up', ...point, extra); clear(); return result }
  try {
    await run({ ...f, pointer, key, state, selected, at, press, clear,
      hover: (x, y, extra) => { at('move', [x, y], { buttons: 0, ...extra }); return name(state().hoveredId) },
      click: async (point, extra) => { at('down', point, extra); await at('up', point, extra); return selected() },
      double: async (point, extra) => { time += 1000; for (let i = 0; i < 2; i++) { pointer('down', ...point, extra); await pointer('up', ...point, extra) } return state().textEditing },
      drag: async ([x, y], dx = 40, dy = 30, extra = {}) => {
        at('down', [x, y], extra); const pressed = selected()
        pointer('move', x + dx, y + dy, extra); const result = { pressed, mode: state().mode, marquee: Boolean(state().marquee), selected: selected() }
        key('Escape'); await pointer('up', x + dx, y + dy, extra); return result
      },
      // One by the keyboard; several with Shift in the middle of their left edges.
      async select(...ids) {
        clear()
        if (ids.length === 1) for (let i = f.interaction.select('first') && 0; i < 20 && selected()[0] !== ids[0]; i++) f.interaction.select('next')
        else for (const id of ids) { const { x, y, props } = f.session.store.get(`shape:${id}`); await this.click([x, y + props.h / 2], { shiftKey: true }) }
        assert.deepEqual(selected(), ids)
      },
    })
  } finally { f.close() }
}

const size = { w: 400, h: 320 }
const boxes = {
  solid: solid('it', 0, 0, 400, 320), hollow: hollow('it', 0, 0, 400, 320), frame: frame('it', 0, 0, 400, 320), note: create('it', 'note', 0, 0),
  text: create('it', 'text', 0, 0, { autoSize: false, w: 400, richText: toRichText('a\nb\nc\nd\ne\nf\ng') }), image: create('it', 'image', 0, 0, size),
  embed: create('it', 'embed', 0, 0, { ...size, url: 'data:text/html,x' }), bookmark: put('it', 'bookmark', 0, 0, { ...size, url: 'https://example.invalid/', assetId: null }),
}

for (const z of [.25, 1, 4]) for (const pointerType of ['mouse', 'pen', 'touch']) test(`离边 8 个屏幕像素以内算点中：${z * 100}% ${pointerType}`, async () => {
  for (const [kind, command] of Object.entries(boxes)) await board([command], async ({ press }) => {
    // Screen offsets from a point of the left edge and from the top left corner.
    const from = async (dx, dy, y = 100) => (await press([200 + dx, 200 + y * z + dy], { pointerType })).length === 1
    const edgeOnly = kind === 'hollow' || kind === 'frame'
    for (const [what, hit, expected] of [
      ['外 7.9', await from(-7.9, 0), true], ['外 8.2', await from(-8.2, 0), false],
      ['角 7.9', await from(-5.6, -5.6, 0), true], ['角 8.3', await from(-5.9, -5.9, 0), false],
      ['里 7.9', await from(7.9, 0), true], ['里 8.2', await from(8.2, 0), !edgeOnly],
    ]) assert.equal(hit, expected, `${kind} ${what}`)
    if (kind === 'frame') for (const [side, x, y, dx, dy] of [['右', 400, 160, -1, 0], ['上', 200, 0, 0, 1], ['下', 200, 320, 0, -1]]) {
      for (const [n, expected] of [[7.9, 1], [8.2, 0], [-7.9, 1], [-8.2, 0]]) assert.equal((await press([200 + x * z + dx * n, 200 + y * z + dy * n], { pointerType })).length, expected, `${side} ${n}`)
    }
  }, { camera: { x: 200 / z, y: 200 / z, z } })
})

for (const z of [.25, 1, 4]) test(`线、箭头和笔迹从中线算 8 个屏幕像素，荧光笔从墨边算：${z * 100}%`, async () => {
  const items = {
    line: line('it', 0, 0, 400, 0, 's'),
    arrow: create('it', 'arrow', 0, 0, { start: { x: 0, y: 0 }, end: { x: 400, y: 0 }, size: 's', arrowheadEnd: 'none' }),
    draw: ink('it', 'draw', 0, 0, [[0, 0], [400, 0]], { size: 's' }), highlight: ink('it', 'highlight', 0, 0, [[0, 0], [400, 0]], { size: 's' }),
  }
  for (const [kind, command] of Object.entries(items)) await board([command], async ({ press }) => {
    const hit = async (dx, dy) => (await press([200 + dx, 200 + dy])).length === 1
    if (kind !== 'highlight') {
      assert.equal(await hit(200 * z, 7.9), true, kind); assert.equal(await hit(200 * z, -7.9), true, kind)
      assert.equal(await hit(200 * z, 8.2), false, kind)
      assert.equal(await hit(-7.9, 0), true, `${kind} 端点外`); assert.equal(await hit(-8.2, 0), false, `${kind} 端点外`)
    } else {
      // Legacy counts from the marker's outline, half a unit past the painted 10.08 (#378).
      const edge = 10.58 * z + 8
      assert.equal(await hit(200 * z, edge - .1), true); assert.equal(await hit(200 * z, edge + .2), false)
    }
  }, { camera: { x: 200 / z, y: 200 / z, z } })
})

// On purpose: what is drawn always counts; legacy misses the rim of thick lines.
test('画出来的墨迹总算点中：放大后比 8 像素宽的线和描边', async () => {
  for (const command of [
    line('it', 0, 0, 400, 0, 'xl'),
    ink('it', 'draw', 0, 0, [[0, 0], [400, 0]], { size: 'xl' }), hollow('it', 0, 0, 400, 300, { size: 'xl' }),
  ]) await board([command], async ({ press }) => {
    assert.deepEqual(await press([600, 200 + 16]), ['it'], command.shapeType)
    assert.deepEqual(await press([600, 200 + 30]), [], command.shapeType)
  }, { camera: { x: 50, y: 50, z: 4 } })
})

test('从上往下找：有实体的挡住下面，空心的线不挡，画框里面到此为止', async () => {
  // Every row: what lies at 300,300 from bottom to top, and what is picked there.
  const at = { x: 300, y: 300 }, S = id => solid(id, 250, 250, 100, 100), edge = (id, off) => hollow(id, 300 + off, 250, 200, 100)
  const across = id => line(id, 250, 300, 100, 0)
  const around = id => hollow(id, 200, 200, 200, 200, { align: 'start', verticalAlign: 'start' })
  const F = id => frame(id, 250, 250, 100, 100), FE = (id, off = 0) => frame(id, 300 + off, 250, 200, 100)
  const label = id => hollow(id, 200, 200, 200, 200, { richText: toRichText('Lab') })
  for (const [what, commands, expected] of [
    ['实心盖实心', [S('a'), S('b')], 'b'],
    ['空心里面看得见下面的实心', [S('a'), around('b')], 'a'],
    ['空心的线在实心上面', [S('a'), edge('b', 0)], 'b'],
    ['空心的线在实心下面', [edge('a', 0), S('b')], 'b'],
    ['两条空心的线，近的先', [edge('a', 2), edge('b', 5)], 'a'],
    ['一样近，上面的先', [edge('a', 5), edge('b', -5)], 'b'],
    ['空心的线让给下面的线条', [across('a'), edge('b', 0)], 'a'],
    ['空心的线让给下面写了字的标签', [label('a'), edge('b', 0)], 'a'],
    ['空心的线盖过下面的画框边', [FE('a'), edge('b', 3)], 'b'],
    ['画框边盖过下面的实心', [S('a'), FE('b')], 'b'],
    ['画框里面挡住下面的实心', [S('a'), F('b')], null],
    ['画框里面挡住下面的线条', [across('a'), F('b')], null],
    ['画框里面挡不住上面的空心线', [S('a'), F('b'), edge('c', 0)], 'c'],
    ['写了字的标签盖住下面的实心', [S('a'), label('b')], 'b'],
    ['没写字的标签位置不挡', [S('a'), hollow('b', 200, 200, 200, 200)], 'a'],
    ['锁住的不挡', [S('a'), S('b'), { type: 'toggle_lock', ids: ['shape:b'] }], 'a'],
    ['看不见的不挡', [S('a'), S('b'), { type: 'update', id: 'shape:b', changes: { opacity: 0 } }], 'a'],
    ['锁住的画框不挡', [S('a'), F('b'), { type: 'toggle_lock', ids: ['shape:b'] }], 'a'],
    ['空心圆的外框角不算', [create('a', 'geo', 290, 290, { w: 200, h: 200, geo: 'ellipse', fill: 'none' })], null],
    ['合上没填色的笔迹里面不算', [ink('a', 'draw', 250, 250, [[0, 0], [100, 0], [100, 100], [0, 100]], { isClosed: true, fill: 'none' })], null],
    ['合上没填色的笔迹的线', [ink('a', 'draw', 305, 250, [[0, 0], [100, 0], [100, 100], [0, 100]], { isClosed: true, fill: 'none' })], 'a'],
    ['合上没填色的笔迹也让近的先', [ink('a', 'draw', 305, 250, [[0, 0], [100, 0], [100, 100], [0, 100]], { isClosed: true, fill: 'none' }), edge('b', -7)], 'a'],
    ['填了色的笔迹里面算', [ink('a', 'draw', 250, 250, [[0, 0], [100, 0], [100, 100], [0, 100]], { isClosed: true, fill: 'solid' })], 'a'],
    ['空心的线让给下面的箭头', [create('a', 'arrow', 250, 300, { start: { x: 0, y: 0 }, end: { x: 100, y: 0 } }), edge('b', 0)], 'a'],
    ['空心的线让给下面的荧光笔', [ink('a', 'highlight', 250, 300, [[0, 0], [100, 0]]), edge('b', 0)], 'a'],
    ['没合上的笔迹两头不连起来算', [ink('a', 'draw', 200, 300, [[0, 0], [100, 150], [200, 0]])], null],
    ['没合上的笔迹挡住下面', [edge('a', 0), ink('b', 'draw', 250, 305, [[0, 0], [100, 0]])], 'b'],
  ]) await board(commands, async ({ hover, press }) => {
    assert.equal(hover(at.x, at.y), expected, `悬停 ${what}`)
    assert.deepEqual(await press([at.x, at.y]), expected ? [expected] : [], `按下 ${what}`)
  })
})

test('写了字的标签按一整块算，没有余量；手指不悬停', async () => {
  const text = richText => ({ richText: toRichText(richText) })
  for (const [what, w, h, props, halfW, halfH] of [
    ['一行短字', 300, 240, { ...text('Lab'), font: 'draw' }, 50, 30.85],
    ['一行长字', 300, 240, { ...text('A longer label here'), font: 'sans' }, 110.5, 30.85],
    ['三行', 200, 200, { ...text('a\nb\nc'), font: 'draw' }, 50, 60.5],
    ['两倍大小', 300, 240, { ...text('Lab'), font: 'draw', scale: 2 }, 75, 61.7],
    ['特大字', 300, 240, { ...text('Lab'), font: 'draw', size: 'xl' }, 50, 37.5],
  ]) await board([hollow('it', 200, 200, w, h, props)], async ({ hover }) => {
    const [x, y] = [200 + w / 2, 200 + h / 2]
    assert.equal(hover(x - halfW + 1, y), 'it', `${what} 左`); assert.equal(hover(x - halfW - 1.5, y), null, `${what} 左外`)
    assert.equal(hover(x, y + halfH - 1), 'it', `${what} 下`); assert.equal(hover(x, y + halfH + 1.5), null, `${what} 下外`)
    assert.equal(hover(x + halfW - 1, y), 'it', `${what} 右`); assert.equal(hover(x + halfW + 1.5, y), null, `${what} 右外`)
    assert.equal(hover(x, y - halfH + 1), 'it', `${what} 上`); assert.equal(hover(x, y - halfH - 1.5), null, `${what} 上外`)
    assert.equal(hover(x, y, { pointerType: 'touch' }), null)
  })
  await board([hollow('it', 200, 200, 300, 240, text('  \n '))], async ({ hover }) => assert.equal(hover(350, 320), null, '只有空格不算写了字'))
  for (const [align, verticalAlign, x, y] of [['start', 'start', 220, 220], ['end', 'end', 480, 420], ['start', 'end', 220, 420]]) await board([hollow('it', 200, 200, 300, 240, { ...text('Lab'), align, verticalAlign })], async ({ hover }) => {
    assert.equal(hover(x, y), 'it'); assert.equal(hover(350, 320), null)
  })
  // An arrow's label: the lines and 4.25 units around.
  await board([create('it', 'arrow', 200, 300, { start: { x: 0, y: 0 }, end: { x: 400, y: 0 }, ...text('Lab'), size: 'm' })], async ({ hover }) => {
    assert.equal(hover(400, 312), 'it'); assert.equal(hover(400, 324), null)
  })
  for (const scale of [1, 2]) await board([create('it', 'arrow', 200, 300, { start: { x: 0, y: 0 }, end: { x: 400, y: 0 }, ...text('Lab'), size: 'm', scale })], async ({ hover, current }) => {
    const { label: { bounds } } = getConnectionGeometry(current().store['shape:it']), y = 300 + bounds.y + bounds.h / 4, reach = 4.25 * scale
    for (const [side, x, dx] of [['左', 200 + bounds.x, -1], ['右', 200 + bounds.x + bounds.w, 1]]) {
      assert.equal(hover(x + dx * (reach - .1), 300 + bounds.y - reach + .1), 'it', `${scale} 倍 ${side}上角`); assert.equal(hover(x + dx * (reach + .2), y - 12 * scale), null, `${scale} 倍 ${side}`)
    }
    assert.equal(hover(400, 300 + bounds.y - reach - .2), null, `${scale} 倍 上`)
  })
})

test('画框名字算点中：悬停、按下、拖动都行，四周再多 8 像素', async () => {
  for (const z of [.5, 1, 2]) await board([frame('it', 200, 200)], async ({ hover, press, drag, double }) => {
    const on = (dx, dy) => hover(200 * z + dx, 200 * z + dy)
    for (const [dx, dy] of [[30, -20], [-14.9, -20], [80, -20], [80.9, -20], [30, -35.9], [-12, 4]]) assert.equal(on(dx, dy), 'it', `${dx},${dy}`)
    for (const [dx, dy] of [[-15.3, -20], [81.5, -20], [30, -36.3], [-12, 8.4], [30, 8.4]]) assert.equal(on(dx, dy), null, `${dx},${dy}`)
    assert.deepEqual(await press([200 * z + 30, 200 * z - 20]), ['it'])
    assert.equal((await drag([200 * z + 30, 200 * z - 20])).mode, 'dragging')
    assert.equal((await double([200 * z + 30, 200 * z - 20])).kind, 'frame')
  }, { camera: { x: 0, y: 0, z }, measureFrameTitle: () => 80 })
  // In drawing order, like everything else; nested and grouped ones too.
  for (const [what, commands, expected] of [
    ['被实心盖住', [frame('it', 200, 200), solid('over', 180, 150)], 'over'], ['盖住实心', [solid('under', 180, 150), frame('it', 200, 200)], 'it'],
    ['画框里的画框', [frame('outer', 100, 100, 500, 400), frame('it', 100, 100, 200, 150, { parentId: 'shape:outer' })], 'it'],
    ['组里的画框', [frame('it', 200, 200), solid('b', 600, 200), { type: 'group_shapes', groupId: 'shape:g', ids: ['shape:it', 'shape:b'] }], 'g'],
  ]) await board(commands, async ({ hover }) => assert.equal(hover(230, 180), expected, what), { measureFrameTitle: () => 80 })
  await board([frame('it', 200, 200)], async ({ hover }) => assert.equal(hover(230, 180), null, '没有名字宽度'))
})

test('没点中东西的单击：空心图形放标签的地方选中它，写没写字都算', async () => {
  for (const props of [{}, { richText: toRichText('Lab') }]) await board([hollow('it', 200, 200, 300, 240, props)], async ({ click, drag, hover }) => {
    const beside = [350 - 56, 320]
    assert.equal(hover(...beside), null)
    const dragged = await drag(beside)
    assert.deepEqual([dragged.pressed, dragged.marquee], [[], true], '按住拖是框选')
    assert.deepEqual(await click(beside), ['it'], '8 像素以内')
    assert.deepEqual(await click([350 - 60, 320]), ['it'], '已选中的里面')
    assert.deepEqual(await click([900, 600]), [])
    assert.deepEqual(await click([350 - 60, 320]), [], '8 像素以外')
    assert.deepEqual(await click([220, 220]), [], '角上')
  })
  for (const z of [.5, 2]) await board([hollow('it', 200, 200, 300, 240)], async ({ click }) => {
    const beside = n => [(350 - 50) * z - n, 320 * z]
    assert.deepEqual(await click(beside(7.9)), ['it'], `${z} 倍 7.9`); await click([1270, 790]); assert.deepEqual(await click(beside(8.2)), [], `${z} 倍 8.2`)
  }, { camera: { x: 0, y: 0, z } })
  // The empty place for one line: half of the shape at most.
  for (const [h, half] of [[240, 30.85], [80, 20]]) for (const side of [-1, 1]) await board([hollow('it', 200, 200, 300, h)], async ({ click }) => {
    assert.deepEqual(await click([350, 200 + h / 2 + side * (half + 7.8)]), ['it'], `${h} ${side}`)
    await click([1200, 700]); assert.deepEqual(await click([350, 200 + h / 2 + side * (half + 8.2)]), [], `${h} ${side} 外`)
  })
  // Only unfilled ones: at the corner of a small filled one there is nothing.
  for (const [fill, expected] of [['none', ['it']], ['solid', []]]) await board([create('it', 'geo', 300, 300, { w: 40, h: 30, fill, richText: toRichText('Lab') })], async ({ click }) => assert.deepEqual(await click([293, 293]), expected, fill))
  await board([hollow('it', 200, 200, 300, 240), { type: 'toggle_lock', ids: ['shape:it'] }], async ({ click }) => assert.deepEqual(await click([350, 320]), [], '锁住的'))
  for (const [what, commands, expected] of [
    ['小的先', [hollow('small', 300, 260, 120, 100), hollow('big', 250, 200, 220, 220)], ['small']],
    ['一样大，上面的先', [hollow('a', 250, 200, 220, 220), hollow('b', 251, 201, 220, 220)], ['b']],
    ['锁住的不抢', [hollow('a', 250, 200, 220, 220), hollow('small', 300, 260, 120, 100), { type: 'toggle_lock', ids: ['shape:small'] }], ['a']],
    ['上面画框挡住', [hollow('a', 250, 200, 220, 220), frame('f', 200, 150, 400, 400)], []],
    ['下面画框不挡', [frame('f', 200, 150, 400, 400), hollow('a', 250, 200, 220, 220)], ['a']],
    ['组里的选中组', [hollow('a', 250, 200, 220, 220), solid('b', 800, 200), { type: 'group_shapes', groupId: 'shape:g', ids: ['shape:a', 'shape:b'] }], ['g']],
  ]) await board(commands, async ({ click }) => assert.deepEqual(await click([360, 310]), expected, what))
  await board([hollow('it', 200, 200, 300, 240), solid('b', 700, 200)], async ({ click }) => {
    await click([720, 220]); assert.deepEqual(await click([350, 320], { shiftKey: true }), ['b', 'it'], 'Shift 加选')
  })
})

test('没选中的画框里面：不悬停，按住拖是框选，松手不选中；已选中的画框和空心图形按里面就能拖', async () => {
  await board([frame('f', 200, 150, 400, 400)], async h => {
    const { hover, drag, click, selected } = h
    assert.equal(hover(400, 350), null)
    const dragged = await drag([400, 350])
    assert.deepEqual([dragged.pressed, dragged.marquee], [[], true]); assert.deepEqual(await click([400, 350]), [])
    await h.select('f'); assert.deepEqual(selected(), ['f'])
    assert.equal(hover(400, 350), null, '选中后里面也不悬停')
    const moved = await drag([400, 350])
    assert.deepEqual([moved.pressed, moved.mode, moved.marquee], [['f'], 'dragging', false])
    assert.deepEqual(await click([400, 350]), ['f']); assert.deepEqual(await click([400, 350], { shiftKey: true }), [])
  })
  for (const [what, command] of [['空心', hollow('it', 200, 200, 300, 240)], ['合上的笔迹', ink('it', 'draw', 200, 200, [[0, 0], [300, 0], [300, 240], [0, 240]], { isClosed: true, fill: 'none' })]]) await board([command], async h => {
    const { drag, click } = h
    assert.equal((await drag([230, 230])).marquee, true, what)
    await h.select('it'); assert.equal((await drag([230, 230])).mode, 'dragging', what)
    assert.deepEqual(await click([230, 230]), ['it'], what)
  })
  // Several selected: a click inside one of them is left with that one.
  await board([frame('f', 200, 150, 300, 300), solid('s', 800, 600)], async h => {
    const { click, drag, selected } = h
    await h.select('f', 's'); assert.deepEqual((await drag([350, 300])).pressed, ['f', 's'])
    assert.deepEqual(selected(), ['f', 's']); assert.deepEqual(await click([350, 300]), ['f'])
  })
  // What is cut off by a frame is not there to hold either.
  await board([frame('f', 200, 150, 300, 300), hollow('it', 200, 50, 300, 200, { align: 'start', verticalAlign: 'end' }, { parentId: 'shape:f' })], async h => {
    await h.click([400, 300]); assert.deepEqual(h.selected(), ['it']); assert.deepEqual(await h.click([470, 230]), ['it'])
    assert.deepEqual(await h.click([600, 230]), [], '被画框裁掉的部分')
  })
  // Inside a selected frame the label of an unfilled shape goes first.
  await board([frame('f', 200, 150, 400, 400), hollow('k', 50, 60, 300, 240, {}, { parentId: 'shape:f' })], async h => {
    await h.select('f'); assert.deepEqual(await h.click([400, 330]), ['k']); await h.select('f'); assert.deepEqual(await h.click([270, 230]), ['f'])
  })
  // Beneath an unselected frame a filled one is only held by its box.
  await board([solid('s', 300, 250), frame('f', 200, 150, 400, 400)], async h => {
    const { click, drag } = h
    await h.select('s'); assert.equal((await drag([350, 290])).mode, 'dragging'); assert.deepEqual(await click([350, 290]), [])
  })
})

test('按下时选择保不保持：已选中的、它的子对象、多选框里的都先保持，松手才定', async () => {
  const three = [solid('a', 100, 100), solid('b', 500, 100), solid('c', 300, 120, 60, 40), solid('d', 100, 500)]
  await board(three, async h => {
    const { click, drag, selected } = h
    await h.select('a', 'b')
    assert.deepEqual((await drag([120, 120])).pressed, ['a', 'b']); assert.deepEqual(await click([120, 120]), ['a'], '点其中一个剩它')
    await h.select('a', 'b'); const third = await drag([320, 140])
    assert.deepEqual([third.pressed, third.mode], [['a', 'b'], 'dragging'], '多选框里的第三个不抢'); assert.deepEqual(selected(), ['a', 'b'])
    assert.deepEqual(await click([320, 140]), ['c'], '点它才选它')
    await h.select('a', 'b'); assert.deepEqual(await click([320, 140], { shiftKey: true }), ['a', 'b', 'c'], 'Shift 松手加上')
    await h.select('a', 'b'); const gap = await drag([250, 140])
    assert.deepEqual([gap.pressed, gap.mode], [['a', 'b'], 'dragging'], '多选框的空处拖动整个选择')
    assert.deepEqual(await click([250, 140], { shiftKey: true }), ['a', 'b']); assert.deepEqual(await click([250, 140]), [], '点空处取消')
    await h.select('a', 'b'); assert.deepEqual((await drag([120, 520])).pressed, ['d'], '框外的马上选中')
    await h.select('a', 'b'); assert.deepEqual((await drag([120, 520], 40, 30, { shiftKey: true })).pressed, ['a', 'b', 'd'])
    await h.select('a', 'b'); assert.deepEqual(await click([120, 120], { shiftKey: true }), ['b'], 'Shift 去掉')
    await h.select('a', 'b'); const copy = await drag([250, 140], 60, 60, { altKey: true })
    assert.equal(copy.mode, 'dragging'); assert.notDeepEqual(copy.selected, ['a', 'b'], 'Alt 拖出副本')
  })
  // A single one: what lies above or below it is selected at once.
  await board([solid('a', 100, 100, 200, 200), solid('b', 150, 150)], async h => {
    const { drag } = h
    await h.select('a'); assert.deepEqual((await drag([200, 200])).pressed, ['b'])
    await h.select('b'); assert.deepEqual((await drag([280, 280])).pressed, ['a'])
  })
  // Its box holds it where nothing is, except a line's or an arrow's.
  for (const [what, command, holds] of [
    ['圆的外框角', create('it', 'geo', 200, 200, { w: 200, h: 200, geo: 'ellipse', fill: 'solid' }), true],
    ['没合上的笔迹', ink('it', 'draw', 200, 200, [[0, 0], [200, 200]]), true],
    ['线', line('it', 200, 200, 200, 200), false],
    ['箭头', create('it', 'arrow', 200, 200, { start: { x: 0, y: 0 }, end: { x: 200, y: 200 } }), false],
  ]) await board([command], async h => {
    const { click, drag } = h
    const point = what === '圆的外框角' ? [215, 215] : [220, 380]
    await h.select('it'); const dragged = await drag(point)
    assert.deepEqual([dragged.mode, dragged.marquee], holds ? ['dragging', false] : [dragged.mode, true], what)
    await h.select('it'); assert.deepEqual(await click(point), [], `${what} 单击取消`)
  })
  await board([line('l', 100, 100, 200, 100), solid('s', 500, 100)], async h => {
    await h.click([100, 100]); await h.click([550, 140], { shiftKey: true }); assert.deepEqual(h.selected(), ['l', 's']); assert.equal((await h.drag([110, 180])).mode, 'dragging', '多选里有线')
  })
  await board([solid('a', 100, 100), solid('b', 300, 100), { type: 'group_shapes', groupId: 'shape:g', ids: ['shape:a', 'shape:b'] }], async h => {
    await h.select('g'); assert.equal((await h.drag([250, 140])).mode, 'dragging', '组的空处')
  })
  await board(three, async h => {
    await h.select('a'); assert.deepEqual((await h.drag([900, 700])).pressed, [], '按在空白处马上取消')
    await h.select('a'); assert.deepEqual((await h.drag([900, 700], 40, 30, { shiftKey: true })).pressed, ['a'], 'Shift 按在空白处先不动')
    await h.select('a'); h.at('down', [900, 700], { button: 3, buttons: 8 }); await h.at('up', [900, 700], { button: 3 }); assert.deepEqual(h.selected(), ['a'], '侧键')
  })
  // A child of a selected frame or group holds it.
  await board([frame('f', 200, 150, 400, 300), solid('k', 50, 60, 100, 80, { parentId: 'shape:f' }), solid('o', 800, 200)], async h => {
    const { click, drag } = h
    await h.select('f'); assert.deepEqual((await drag([300, 250])).pressed, ['f'])
    assert.deepEqual(await click([300, 250]), ['k'])
    await h.select('f'); assert.deepEqual(await click([300, 250], { shiftKey: true }), ['k'], 'Shift 换成子对象')
    await h.select('f', 'o'); assert.deepEqual(await click([300, 250], { shiftKey: true }), ['o', 'k'])
  })
  // Turned boxes are measured turned.
  await board([solid('a', 300, 200, 200, 60, { rotation: Math.PI / 4 })], async h => {
    const { drag } = h
    await h.select('a'); assert.equal((await drag([440, 220])).marquee, true); await h.select('a')
    assert.equal((await drag([360, 300])).mode, 'dragging')
  })
})

test('双击：点中的、已选中的里面、放标签的地方都能进去写字，其余新建文字', async () => {
  for (const [what, commands, point, kind, prepare] of [
    ['空心的标签处', [hollow('it', 200, 200, 300, 240)], [350, 320], 'it'], ['空心的角', [hollow('it', 200, 200, 300, 240)], [230, 230], 'new'],
    ['选中的空心的角', [hollow('it', 200, 200, 300, 240)], [230, 230], 'it', ['it']],
    ['画框里面', [frame('it', 200, 150, 400, 400)], [400, 350], 'new'], ['选中的画框里面', [frame('it', 200, 150, 400, 400)], [400, 350], 'it', ['it']],
    ['画框边', [frame('it', 200, 150, 400, 400)], [400, 155], 'it'],
    ['实心外 6 像素', [solid('it', 200, 200)], [194, 240], 'it'], ['实心外 10 像素', [solid('it', 200, 200)], [190, 240], 'new'],
    ['多选框的空处', [solid('a', 100, 100), solid('b', 500, 100)], [300, 140], 'new', ['a', 'b']],
    ['圆的外框角', [create('it', 'geo', 200, 200, { w: 200, h: 200, geo: 'ellipse', fill: 'solid' })], [215, 215], 'new', ['it']],
    ['锁住的实心', [solid('it', 200, 200), { type: 'toggle_lock', ids: ['shape:it'] }], [240, 240], 'new'],
    ['画框下面选中的实心', [solid('it', 300, 250), frame('f', 200, 150, 400, 400)], [350, 290], 'new', ['it']],
  ]) await board(commands, async h => {
    const { double, at, click } = h
    if (prepare) await h.select(...prepare)
    const editing = await double(point)
    assert.ok(editing, what)
    if (kind === 'new') assert.ok(!commands.some(c => c.id === editing.id), `${what} 应新建文字`)
    else assert.equal(editing.id, `shape:${kind}`, what)
  })
})

test('双击组：点中的或标签处的成员都能进组并编辑它，按着 Shift 只选中', async () => {
  const members = [hollow('h', 200, 200, 300, 240), solid('s', 700, 200), { type: 'group_shapes', groupId: 'shape:g', ids: ['shape:h', 'shape:s'] }]
  for (const [point, expected] of [[[720, 220], 's'], [[350, 320], 'h'], [[500, 300], 'h']]) await board(members, async ({ double, selected, state }) => {
    const editing = await double(point); assert.deepEqual([editing?.id, selected(), state().focusedGroupId], [`shape:${expected}`, [expected], 'shape:g'])
  })
  // Between the members there is nothing to enter by.
  await board(members, async h => { await h.select('g'); await h.double([600, 320]); assert.notEqual(h.state().focusedGroupId, 'shape:g') })
  await board(members, async h => { assert.equal(await h.double([720, 220], { shiftKey: true }), null); assert.deepEqual([h.selected(), h.state().focusedGroupId], [['s'], 'shape:g']) })
})

test('右键：选择框里保持；否则选中点中的、标签处的、所在的画框；空白处取消', async () => {
  const commands = [frame('f', 600, 100, 300, 300), hollow('h', 100, 400, 300, 240), solid('a', 100, 100), solid('b', 400, 100), solid('c', 260, 120, 60, 40)]
  await board(commands, async h => {
    const { at, press, selected, state, hover, click } = h
    const right = async point => { at('down', point, { button: 2, buttons: 2 }); assert.equal(state().mode, 'idle'); await at('up', point, { button: 2 }); return selected() }
    await h.select('a', 'b'); assert.deepEqual(await right([280, 140]), ['a', 'b'], '多选框里的第三个')
    assert.deepEqual(await right([230, 140]), ['a', 'b'], '多选框的空处'); assert.deepEqual(await right([120, 120]), ['a', 'b'])
    h.clear(); assert.deepEqual(await right([120, 120]), ['a']); assert.deepEqual(await right([420, 120]), ['b'], '换一个')
    assert.deepEqual(await right([250, 520]), ['h'], '空心的标签处'); h.clear(); assert.deepEqual(await right([120, 420]), [], '空心的角')
    assert.deepEqual(await right([750, 250]), ['f'], '画框里面'); assert.deepEqual(await right([1000, 700]), [])
  })
  await board([solid('a', 100, 100), solid('b', 300, 100), { type: 'group_shapes', groupId: 'shape:g', ids: ['shape:a', 'shape:b'] }], async ({ at, selected, click, state }) => {
    at('down', [96, 140], { button: 2, buttons: 2 }); await at('up', [96, 140], { button: 2 }); assert.deepEqual(selected(), ['g'])
    await click([120, 120]); await click([120, 120]); assert.equal(state().focusedGroupId, 'shape:g')
    at('down', [900, 700], { button: 2, buttons: 2 }); await at('up', [900, 700], { button: 2 })
    assert.deepEqual([selected(), state().focusedGroupId], [[], 'page:page'])
  })
})

test('右键：选了几个以后点其中一个的边也保持；正在写字时不换选择', async () => {
  await board([solid('a', 100, 100), solid('b', 300, 100), hollow('h', 600, 100, 300, 240)], async h => {
    const right = async point => { h.at('down', point, { button: 2, buttons: 2 }); await h.at('up', point, { button: 2 }); return h.selected() }
    await h.select('a', 'b'); assert.deepEqual(await right([96, 140]), ['a', 'b'])
    await h.double([750, 220]); assert.equal(h.state().textEditing?.id, 'shape:h')
    h.at('down', [120, 120], { button: 2, buttons: 2 }); assert.equal(h.state().textEditing?.id, 'shape:h'); assert.deepEqual(h.selected(), ['h'])
  })
})

test('组里：选中的空心成员按里面不离开组，Shift 点选择框空处也不离开', async () => {
  await board([hollow('h', 200, 200, 300, 240), solid('s', 700, 200), { type: 'group_shapes', groupId: 'shape:g', ids: ['shape:h', 'shape:s'] }], async h => {
    await h.click([499, 300]); await h.click([499, 300]); assert.deepEqual([h.selected(), h.state().focusedGroupId], [['h'], 'shape:g'])
    assert.deepEqual([await h.click([230, 230]), h.state().focusedGroupId], [['h'], 'shape:g'])
    await h.click([720, 220], { shiftKey: true }); assert.deepEqual(h.selected(), ['h', 's'])
    assert.deepEqual([await h.click([600, 250], { shiftKey: true }), h.state().focusedGroupId], [['h', 's'], 'shape:g'])
    assert.deepEqual([await h.click([600, 250]), h.state().focusedGroupId], [[], 'page:page'])
  })
})

test('组里选了两个，按住它们中间的外人：还在组里拖；点它才离开组', async () => {
  await board([solid('a', 100, 100), solid('b', 500, 100), { type: 'group_shapes', groupId: 'shape:g', ids: ['shape:a', 'shape:b'] }, solid('out', 300, 120, 60, 40)], async h => {
    const enter = async () => { await h.click([120, 120]); await h.click([120, 120]); await h.click([520, 120], { shiftKey: true }); assert.deepEqual([h.selected(), h.state().focusedGroupId], [['a', 'b'], 'shape:g']) }
    await enter(); const moved = await h.drag([320, 140]); assert.deepEqual([moved.pressed, moved.mode, h.state().focusedGroupId], [['a', 'b'], 'dragging', 'shape:g'])
    assert.deepEqual([await h.click([320, 140]), h.state().focusedGroupId], [['out'], 'page:page'])
  })
  await board([solid('a', 100, 100), solid('b', 500, 100), { type: 'group_shapes', groupId: 'shape:g', ids: ['shape:a', 'shape:b'] }, solid('far', 300, 400, 60, 40)], async h => {
    await h.click([120, 120]); await h.click([120, 120]); assert.equal(h.state().focusedGroupId, 'shape:g')
    const moved = await h.drag([320, 420]); assert.deepEqual([moved.pressed, moved.mode, h.state().focusedGroupId], [['far'], 'dragging', 'page:page'], '没按在选择上：马上离开组')
  })
})

test('箭头尖算点中；删掉的画框不留下名字；没有大小的不算', async () => {
  await board([create('it', 'arrow', 0, 0, { start: { x: 0, y: 0 }, end: { x: 200, y: 0 }, size: 'xl', arrowheadEnd: 'triangle' })], async ({ press, current }) => {
    const { heads: [head] } = getConnectionGeometry(current().store['shape:it']), tip = head.points.reduce((a, b) => b.y > a.y ? b : a)
    assert.ok(tip.y * 4 > 30); assert.deepEqual(await press([200 + tip.x * 4, 200 + tip.y * 4 + 7.5]), ['it'])
  }, { camera: { x: 50, y: 50, z: 4 } })
  await board([frame('f', 200, 200), solid('s', 700, 200)], async ({ hover, remote }) => {
    assert.equal(hover(230, 180), 'f'); await remote([{ type: 'delete', ids: ['shape:f'] }]); assert.equal(hover(231, 180), null)
  }, { measureFrameTitle: () => 80 })
  const geo = { id: 'shape:x', type: 'geo', props: { geo: 'rectangle', w: 0, h: 80, fill: 'solid', size: 'm', scale: 1 } }
  for (const shape of [geo, { ...geo, props: { ...geo.props, w: 10, geo: 'unknown' } }, { id: 'shape:g', type: 'group', props: {} }]) {
    assert.equal(getShapeHit(shape, { x: 0, y: 40 }), null); assert.equal(pointInShape(shape, { x: 0, y: 40 }, 8), false)
  }
})

test('拖动中规则不变：按下时定下的对象一直跟手，经过别的对象不换', async () => {
  await board([hollow('it', 200, 200, 300, 240), solid('over', 700, 200, 200, 200), frame('f', 200, 500, 300, 200)], async h => {
    const { at, pointer, state, selected, session } = h
    await h.select('it'); at('down', [230, 230])
    for (const point of [[300, 300], [760, 260], [300, 560], [260, 240]]) { pointer('move', ...point); assert.deepEqual([selected(), state().mode], [['it'], 'dragging']) }
    assert.deepEqual([session.store.get('shape:it').x, session.store.get('shape:it').y], [230, 210])
    await pointer('cancel', 260, 240)
  })
  await board([frame('f', 200, 150, 400, 400), solid('a', 250, 200)], async ({ at, pointer, state, selected }) => {
    at('down', [500, 450])
    pointer('move', 300, 220); assert.ok(state().marquee); assert.deepEqual(selected(), ['a'])
    await pointer('up', 300, 220); assert.deepEqual(selected(), ['a'])
  })
})
