import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { creationFixture } from './creation-test-fixture.mjs'
import { createConnectionContext, getConnectionGeometry, getShapeBounds, getShapeBox, getShapePageBounds } from '../renderer/geometry.js'

// Where a star or heart is seen inside its box, and which box each use takes (#380). Every
// number was read from the isolated legacy editor on 2026-12-04, through its public geometry
// and native input: a 200 × 100 shape at (100, 100) unless said otherwise.
const near = (actual, expected, label) =>
  assert.ok(actual.length === expected.length && actual.every((v, i) => Math.abs(v - expected[i]) < 1e-9), `${label}: ${actual} != ${expected}`)
const geo = (id, kind, x, y, w, h, extra = {}) =>
  ({ type: 'create_shape', id: `shape:${id}`, shapeType: 'geo', x, y, props: { geo: kind, w, h, dash: 'solid', fill: 'none', size: 'm' }, ...extra })
const placed = record => [record.x, record.y, record.props.w, record.props.h]
const kinds = ['rectangle', 'ellipse', 'triangle', 'diamond', 'pentagon', 'hexagon', 'octagon', 'star', 'rhombus', 'rhombus-2', 'oval', 'trapezoid',
  'arrow-right', 'arrow-left', 'arrow-up', 'arrow-down', 'x-box', 'check-box', 'heart', 'cloud']
function pageBox(kind, w, h, rotation = 0) {
  const shape = { id: 'shape:S', typeName: 'shape', type: 'geo', parentId: 'page:page', x: 100, y: 100, rotation, props: { geo: kind, w, h } }
  const b = getShapePageBounds({ store: { [shape.id]: shape } }, shape.id)
  return [b.x, b.y, b.w, b.h]
}

const seen = {
  star: { '200x100': [100.23954645971665, 100, 199.52090708056667, 99.08813728906051],
    '100x200': [100.11977322985832, 100, 99.76045354028334, 198.17627457812102],
    '60x60': [100.071863937915, 100, 59.856272124170005, 59.452882373436296], '30x20': [100.0359319689575, 100, 29.928136062085002, 19.817627457812108] },
  heart: { '200x100': [100, 100.5625, 200, 99.4375], '100x200': [100, 101.125, 100, 198.875], '60x60': [100, 100.3375, 60, 59.662499999999994],
    '30x20': [100, 100.1125, 30, 19.887500000000003] },
}
test('星形、心形按看得见的外形定外框，其余 18 种撑满宽高；对象存的宽高框都不变', () => {
  for (const kind of kinds) for (const size of ['200x100', '100x200', '60x60', '30x20']) {
    const [w, h] = size.split('x').map(Number), shape = { type: 'geo', props: { geo: kind, w, h } }
    assert.deepEqual(getShapeBox(shape), { x: 0, y: 0, w, h }, `${kind} ${size} 存的框`)
    if (seen[kind]) near(pageBox(kind, w, h), seen[kind][size], `${kind} ${size}`)
    else assert.deepEqual(getShapeBounds(shape), { x: 0, y: 0, w, h }, `${kind} ${size}`)
  }
})

test('转过的星形、心形，外框按旧版量外形的点算', () => {
  const turned = {
    star: [[57.04786750303052, 126.93217491020897, 157.44131382407002, 157.44131382407005],
      [0.9118627109394737, 100.23954645971665, 99.08813728906053, 199.52090708056667]],
    // Legacy takes a heart at ten points along each curve: its box tops out at their middle.
    heart: [[72.16827709249749, 115.1179429817684, 154.13513616304363, 154.13513616304363], [0, 100, 99.43750000000001, 200]],
    rectangle: [[29.28932188134526, 100, 212.13203435596427, 212.13203435596427], [0, 100, 100.00000000000001, 200]],
  }
  for (const [kind, [eighth, quarter]] of Object.entries(turned)) {
    near(pageBox(kind, 200, 100, Math.PI / 4), eighth, `${kind} 45°`)
    near(pageBox(kind, 200, 100, Math.PI / 2), quarter, `${kind} 90°`)
  }
})

async function create(kind, to, modifiers = {}) {
  const f = await creationFixture()
  try {
    f.interaction.setCreationOptions({ geo: kind })
    f.interaction.setTool('geo')
    f.pointer('down', 500, 350)
    if (to) f.pointer('move', to[0], to[1], modifiers)
    await f.pointer('up', ...(to || [500, 350]), modifiers)
    return placed(f.shapes()[0])
  } finally { f.close() }
}
test('从 (500,350) 往各方向拖出星形、心形：看得见的外形填满拖出的框，点一下按存的框居中', async () => {
  const dragged = {
    star: {
      'left-up': [349.81870814469346, 269.2545941259288, 150.362583710613, 80.7454058740712],
      'left-down': [349.81870814469346, 350, 150.362583710613, 80.72700079076078],
      'right-up': [499.82110936132005, 269.2545941259288, 150.35778127735986, 80.7454058740712],
      'alt-left-up': [349.637416289387, 268.5091882518576, 301.725167421226, 162.4908117481424],
      'shift-left-up': [349.81870814469346, 199.637416289387, 150.362583710613, 150.362583710613],
      click: [400, 255, 200, 190],
    },
    heart: {
      'left-up': [350, 270, 150, 80.4582023884357], 'left-down': [350, 349.5531112507849, 150, 80.44688874921506],
      'right-up': [500, 270, 150, 80.4582023884357], 'alt-left-up': [350, 270, 301, 161.9164047768714],
      'shift-left-up': [350, 200.84937500000137, 150, 150], click: [400, 250, 200, 200],
    },
  }
  const moves = { 'left-up': [[350, 270]], 'left-down': [[350, 430]], 'right-up': [[650, 270]], 'alt-left-up': [[350, 270], { altKey: true }],
    'shift-left-up': [[350, 270], { shiftKey: true }], click: [null] }
  for (const [kind, cases] of Object.entries(dragged)) for (const [name, expected] of Object.entries(cases)) {
    near(await create(kind, ...moves[name]), expected, `${kind} ${name}`)
  }
})

// The star's flips read y 48.61962260, h 51.38037740 and x 39.68782656, w 60.62433162 in legacy:
// its pointer ended 2^-18 short of the 150 travelled up and 2^-16 of the 260 across, Chromium
// carrying mouse positions in single precision. Here the travel is exact.
const flipped = [48.619618751718896, 51.380381248281104], across = [39.68784183854386, 60.62431632291228]
test('拖缩放手柄：倍数按看得见的外框算，存的框跟着走，翻过来时星形的顶仍贴着框顶', async () => {
  const cases = {
    star: [
      [[299.7604535402833, 199.0881372890605], [50, 30], [99.93996958433536, 100, 250.12006083132928, 130.27607624965623]],
      [[100.23954645971665, 100], [-20, -10], [79.97598783373417, 90, 220.0480243325317, 110.09202541655208]],
      [[299.7604535402833, 199.0881372890605], [0, -150], [100, flipped[0], 200, flipped[1]]],
      [[299.7604535402833, 199.0881372890605], [-260, 0], [across[0], 100, across[1], 100]],
      [[299.7604535402833, 199.0881372890605], [-260, -150], [across[0], flipped[0], across[1], flipped[1]]],
    ],
    heart: [
      [[300, 200], [50, 30], [100, 99.83029541169076, 250, 130.16970458830923]],
      [[100, 100.5625], [-20, -10], [79.99999999999997, 89.94343180389693, 220.00000000000003, 110.05656819610307]],
      [[300, 200], [0, -150], [100, 50, 200, 50.84852294154619]],
      [[300, 200], [-260, 0], [40, 100, 60, 100]],
      [[300, 200], [-260, -150], [40, 50, 60, 50.84852294154619]],
    ],
  }
  for (const [kind, drags] of Object.entries(cases)) for (const [from, by, expected] of drags) {
    const f = await creationFixture({ commands: [geo('S', kind, 100, 100, 200, 100)] })
    try {
      await f.click(200, 150)
      const to = [from[0] + by[0], from[1] + by[1]]
      f.pointer('down', ...from)
      f.pointer('move', ...to)
      await f.pointer('up', ...to)
      near(placed(f.shapes()[0]), expected, `${kind} ${by}`)
    } finally { f.close() }
  }
})

test('按住 Cmd 拖动时吸附到星形看得见的角', async () => {
  for (const [kind, corner] of [['star', [299.7604535402833, 199.0881372890605]], ['heart', [300, 200]]]) {
    const f = await creationFixture({ commands: [geo('S', kind, 100, 100, 200, 100), geo('R', 'rectangle', 400, 300, 50, 50)] })
    try {
      await f.click(425, 325)
      f.pointer('down', 425, 325)
      f.pointer('move', 328, 226.5)
      f.key('Meta', { metaKey: true })
      f.pointer('move', 328, 226.5, { metaKey: true })
      await f.pointer('up', 328, 226.5, { metaKey: true })
      const r = f.current().store['shape:R']
      near([r.x, r.y], corner, kind)
    } finally { f.close() }
  }
})

async function laidOut(kind, others, command, ids) {
  const layout = { ...command, ids: ids.map(id => `shape:${id}`) }
  const f = await creationFixture({ commands: [geo('S', kind, ...(others.S || [100, 100]), 200, 100), ...others.list, layout] })
  try { return f.current().store } finally { f.close() }
}
test('对齐、分布、拉伸都按看得见的外框', async () => {
  const R = { list: [geo('R', 'rectangle', 150, 300, 80, 50)] }
  const align = {
    star: { left: ['R', 'x', 100.23954645971665], right: ['R', 'x', 219.76045354028332], top: ['R', 'y', 100], bottom: ['S', 'y', 250.9118627109395] },
    heart: { left: ['R', 'x', 100], right: ['R', 'x', 220], top: ['R', 'y', 100.5625], bottom: ['S', 'y', 250] } }
  for (const [kind, cases] of Object.entries(align)) for (const [alignment, [id, key, value]] of Object.entries(cases)) {
    const store = await laidOut(kind, R, { type: 'align_shapes', alignment }, ['S', 'R'])
    near([store[`shape:${id}`][key]], [value], `${kind} ${alignment}`)
  }
  for (const [kind, x] of [['star', 225.00000000000003], ['heart', 225]]) {
    const store = await laidOut(kind, { S: [200, 100], list: [geo('A', 'rectangle', 0, 100, 50, 50), geo('B', 'rectangle', 600, 100, 50, 50)] },
      { type: 'distribute_shapes', axis: 'x' }, ['A', 'S', 'B'])
    near([store['shape:S'].x], [x], `${kind} 分布`)
  }
  for (const [kind, expected] of [['star', [49.63981750601216, 100, 300.7203649879757, 100]], ['heart', [50, 100, 300, 100]]]) {
    const store = await laidOut(kind, { list: [geo('R', 'rectangle', 50, 300, 300, 50)] }, { type: 'stretch_shapes', axis: 'x' }, ['S', 'R'])
    near(placed(store['shape:S']), expected, `${kind} 拉伸`)
  }
})

test('箭头接点、链接按钮按看得见的外框', async () => {
  const ends = {
    star: [[[250, 600], [0.75, 1], [249.88022677014166, 198.9890491517715]], [[700, 150], [1, 0.5], [299.56093263320275, 149.54406864453026]],
      [[250, -300], [0.75, 0], [249.88022677014166, 100.09908813728907]], [[-300, 150], [0, 0.5], [100.43906736679719, 149.54406864453026]]],
    heart: [[[250, 600], [0.75, 1], [250, 199.90056249999998]], [[700, 150], [1, 0.5], [299.8, 150.28125]],
      [[250, -300], [0.75, 0], [250, 100.66193750000002]], [[-300, 150], [0, 0.5], [100.19999999999999, 150.28125]]],
  }
  for (const [kind, arrows] of Object.entries(ends)) for (const [start, [ax, ay], expected] of arrows) {
    const arrow = { type: 'create_shape', id: 'shape:x', shapeType: 'arrow', x: start[0], y: start[1],
      props: { dash: 'solid', size: 'm', bend: 0, start: { x: 0, y: 0 }, end: { x: 10, y: 10 }, arrowheadStart: 'none', arrowheadEnd: 'none' } }
    const binding = { type: 'put', record: { id: 'binding:end', typeName: 'binding', type: 'arrow', fromId: 'shape:x', toId: 'shape:S', meta: {},
      props: { terminal: 'end', normalizedAnchor: { x: ax, y: ay }, isPrecise: true, isExact: true, snap: 'none' } } }
    const f = await creationFixture({ commands: [geo('S', kind, 100, 100, 200, 100), arrow, binding] })
    try {
      const snapshot = f.current(), end = getConnectionGeometry(snapshot.store['shape:x'], createConnectionContext(snapshot)).path.at(1)
      near([start[0] + end.x, start[1] + end.y], expected, `${kind} ${ax},${ay}`)
    } finally { f.close() }
  }
  // Legacy puts the link at the object's own corner, sized by where it is seen.
  for (const [kind, size] of [['star', [199.52090708056667, 99.08813728906053]], ['heart', [200, 99.4375]]]) {
    const link = { type: 'update', id: 'shape:S', changes: { props: { url: 'https://example.com' } } }
    const f = await creationFixture({ commands: [geo('S', kind, 100, 100, 200, 100), link] })
    try {
      const [link] = f.interaction.getLinks().items
      near([link.bounds.x, link.bounds.y, link.bounds.w, link.bounds.h, link.origin.x, link.origin.y], [0, 0, ...size, 100, 100], `${kind} 链接`)
    } finally { f.close() }
  }
})
