import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvasSnapshot } from '../model/index.js'
import { executeCanvasCommands } from '../engine/index.js'
import { getShapeTextLayout, getTextLinkAt, measureText, pageToShapePoint, shapeToPagePoint } from '../renderer/geometry.js'
import { creationFixture } from './creation-test-fixture.mjs'
import { doc, li, link, p, t, ul } from './renderer-preview/text-format-cases.js'

const A = 'https://example.invalid/a', B = 'https://example.invalid/b'
const rich = doc(p(t('aa '), t('LINK', link(A)), t(' bb')))
const create = (shapeType, props, rest) => ({ type: 'create_shape', id: 'shape:it', shapeType, x: 200, y: 200, ...rest, props: { richText: rich, font: 'sans', ...props } })
const build = (...commands) => executeCanvasCommands(createCanvasSnapshot(), commands).snapshot.store
const width = (text, size) => measureText(text, { font: 'sans', size }).width
// The stretch of one row in which a link answers, in the shape's coordinates.
function stretch(shape, y, from, to, context) {
  const hits = []
  for (let x = from; x <= to; x += .25) if (getTextLinkAt(shape, { x, y }, context)) hits.push(x)
  return { from: hits[0], to: hits.at(-1), solid: hits.length === Math.round((hits.at(-1) - hits[0]) / .25) + 1 }
}

test('四种文字对象上，链接的位置就是那几个字所在的位置', () => {
  for (const [type, props] of [['text', { autoSize: true, w: 300 }], ['text', { autoSize: true, w: 300, scale: 2 }], ['geo', { w: 300, h: 200 }], ['geo', { w: 300, h: 200, align: 'end', verticalAlign: 'start' }], ['note', {}], ['note', { scale: 2 }], ['arrow', { end: { x: 400, y: 0 } }]]) {
    const store = build(create(type, props)), shape = store['shape:it'], layout = getShapeTextLayout(shape), scale = type === 'geo' ? 1 : layout.scale || 1
    const [line] = layout.lines, origin = type === 'geo' ? layout : { x: 0, y: 0 }, left = (origin.x + line.left) * scale, y = (origin.y + line.top + line.height / 2) * scale
    const found = stretch(shape, y, left - 20, left + line.width * scale + 20)
    assert.ok(found.solid, type)
    assert.ok(Math.abs(found.from - (left + width('aa ', layout.size) * scale)) <= .5, `${type} 左端`)
    assert.ok(Math.abs(found.to - found.from - width('LINK', layout.size) * scale) <= .5, `${type} 宽度`)
    const middle = (found.from + found.to) / 2
    assert.equal(getTextLinkAt(shape, { x: middle, y }), A)
    for (const dy of [-line.height, line.height]) assert.equal(getTextLinkAt(shape, { x: middle, y: y + dy * scale * .51 }), null, `${type} 行外`)
  }
})

test('折行、列表和从右到左文字里的链接逐段命中，行与行之间不多不少', () => {
  const wrapped = build(create('text', { autoSize: false, w: 120, richText: doc(p(t('start '), t('a link that wraps twice over', link(A)), t(' end'))) }))['shape:it']
  const { lines } = getShapeTextLayout(wrapped)
  assert.ok(lines.length >= 3)
  for (const line of lines) {
    const own = line.runs.filter(run => run.link).length
    const found = stretch(wrapped, line.top + line.height / 2, -20, 160)
    assert.equal(found.from !== undefined, own > 0)
    if (own === line.runs.length) { assert.ok(Math.abs(found.from - line.left) <= .5); assert.ok(found.to <= line.left + line.width + .5) }
  }
  const listed = build(create('text', { autoSize: true, w: 300, richText: doc(ul(li(p(t('x '), t('LINK', link(B)))))) }))['shape:it'], [item] = getShapeTextLayout(listed).lines
  const found = stretch(listed, item.top + item.height / 2, -20, 200)
  assert.ok(Math.abs(found.from - (item.left + width('x ', 24))) <= .5)
  // The address is written left to right inside a right-to-left line.
  const rtl = build(create('text', { autoSize: true, w: 300, richText: doc(p(t('שלום '), t('LINK', link(B)), t(' עולם'))) }))['shape:it'], [row] = getShapeTextLayout(rtl).lines
  const inside = stretch(rtl, row.top + row.height / 2, -20, 300)
  assert.ok(inside.solid); assert.ok(Math.abs(inside.to - inside.from - width('LINK', 24)) <= .5)
  assert.ok(Math.abs(inside.from - (row.left + width('עולם', 24) + width(' ', 24))) <= 1)
})

test('没有链接或没有文字的对象不做排版也不报错', () => {
  const store = build(create('text', { richText: doc(p(t('plain'))), w: 300 }), { type: 'create_shape', id: 'shape:frame', shapeType: 'frame', props: { w: 100, h: 100, name: 'x' } })
  assert.equal(getTextLinkAt(store['shape:it'], { x: 5, y: 5 }), null)
  assert.equal(getTextLinkAt(store['shape:frame'], { x: 5, y: 5 }), null)
  assert.equal(getTextLinkAt(undefined, { x: 0, y: 0 }), null)
})

async function linkFixture({ commands = [create('text', { autoSize: true, w: 300 })], ...options } = {}) {
  const opened = [], f = await creationFixture({ commands, openLink: url => opened.push(url), ...options })
  const at = (id = 'shape:it', part = .5) => {
    const { store } = f.current(), shape = store[id], layout = getShapeTextLayout(shape), scale = shape.type === 'geo' ? 1 : layout.scale || 1
    const origin = shape.type === 'geo' ? layout : { x: 0, y: 0 }, [line] = layout.lines
    const point = shapeToPagePoint({ store }, id, { x: (origin.x + line.left + width('aa ', layout.size) + width('LINK', layout.size) * part) * scale, y: (origin.y + line.top + line.height / 2) * scale })
    const { camera } = f.interaction.state.get()
    return { x: (point.x + camera.x) * camera.z, y: (point.y + camera.y) * camera.z }
  }
  return { ...f, opened, at, tap: async (point, extra) => f.click(point.x, point.y, extra) }
}

// Legacy native clicks, 2026-11-30.
test('选择工具下松手打开链接，同时照常选中；字的其他部分不打开', async () => {
  for (const [type, props] of [['text', { autoSize: true, w: 300 }], ['geo', { w: 300, h: 200 }], ['note', {}], ['arrow', { end: { x: 400, y: 0 } }]]) {
    const f = await linkFixture({ commands: [create(type, props)] })
    try {
      const point = f.at()
      f.pointer('down', point.x, point.y); assert.deepEqual(f.opened, [], '按下还不打开')
      await f.pointer('up', point.x, point.y)
      assert.deepEqual(f.opened, [A], type)
      assert.deepEqual(f.interaction.state.get().selectedIds, type === 'geo' ? f.interaction.state.get().selectedIds : ['shape:it'])
      assert.equal(f.interaction.state.get().textEditing, null)
      const before = f.at('shape:it', -.4)
      f.pointer('down', 1200, 780); await f.pointer('up', 1200, 780)
      await f.tap(before)
      assert.deepEqual(f.opened, [A], '旁边的字')
      assert.deepEqual(f.commits, [])
    } finally { f.close() }
  }
})

test('旋转、缩放、平移、锁定和组内的链接照样打开，已选中时也打开', async () => {
  for (const [label, commands, prepare] of [
    ['旋转', [create('text', { autoSize: true, w: 300 }, { rotation: .7 })]],
    ['缩放平移', [create('text', { autoSize: true, w: 300 })], f => f.interaction.setCamera({ x: -60, y: 30, z: 2 })],
    ['锁定', [create('text', { autoSize: true, w: 300 }), { type: 'update', id: 'shape:it', changes: { isLocked: true } }]],
    ['画框内', [{ type: 'create_shape', id: 'shape:frame', shapeType: 'frame', x: 150, y: 150, props: { w: 500, h: 300, name: 'x' } }, create('text', { autoSize: true, w: 300 }, { parentId: 'shape:frame', x: 60, y: 70 })]],
    ['组内', [create('text', { autoSize: true, w: 300 }), { type: 'create_shape', id: 'shape:other', shapeType: 'geo', x: 600, y: 200, props: { w: 50, h: 50 } }, { type: 'group_shapes', ids: ['shape:it', 'shape:other'], groupId: 'shape:group' }]],
    ['已选中', [create('text', { autoSize: true, w: 300 })], f => f.interaction.select('all')],
  ]) {
    const f = await linkFixture({ commands })
    try { await prepare?.(f); await f.tap(f.at()); assert.deepEqual(f.opened, [A], label) } finally { f.close() }
  }
})

test('拖动、右键、Shift 和 Alt 点击、其他工具、正在编辑的文字都不打开', async () => {
  for (const [label, run] of [
    ['拖动', async (f, point) => { f.pointer('down', point.x, point.y); f.pointer('move', point.x + 30, point.y); await f.pointer('up', point.x + 30, point.y) }],
    ['拖开再拖回', async (f, point) => { f.pointer('down', point.x, point.y); f.pointer('move', point.x + 30, point.y); f.pointer('move', point.x, point.y); await f.pointer('up', point.x, point.y) }],
    ['右键', async (f, point) => { f.pointer('down', point.x, point.y, { button: 2 }); await f.pointer('up', point.x, point.y, { button: 2 }) }],
    ['Shift', (f, point) => f.tap(point, { shiftKey: true })], ['Alt', (f, point) => f.tap(point, { altKey: true })],
    ['取消', async (f, point) => { f.pointer('down', point.x, point.y); await f.pointer('cancel', point.x, point.y) }],
    ['手形', async (f, point) => { f.interaction.setTool('hand'); await f.tap(point) }],
    ['画笔', async (f, point) => { f.interaction.setTool('draw'); await f.tap(point) }],
    ['文字工具', async (f, point) => { f.interaction.setTool('text'); await f.tap(point) }],
  ]) {
    const f = await linkFixture()
    try { await run(f, f.at()); assert.deepEqual(f.opened, [], label) } finally { f.close() }
  }
})

test('双击进入编辑，只打开一次', async () => {
  const f = await linkFixture()
  try {
    const point = f.at()
    await f.tap(point); await f.tap(point)
    assert.equal(f.interaction.state.get().textEditing?.id, 'shape:it'); assert.deepEqual(f.opened, [A])
  } finally { f.close() }
})

test('双击组合里的链接进入组合，也只打开一次', async () => {
  const f = await linkFixture({ commands: [create('text', { autoSize: true, w: 300 }), { type: 'create_shape', id: 'shape:other', shapeType: 'geo', x: 600, y: 200, props: { w: 50, h: 50 } }, { type: 'group_shapes', ids: ['shape:it', 'shape:other'], groupId: 'shape:group' }] })
  try {
    const point = f.at()
    await f.tap(point); await f.tap(point)
    assert.equal(f.interaction.state.get().focusedGroupId, 'shape:group'); assert.deepEqual(f.opened, [A])
  } finally { f.close() }
})

test('链接被别的东西盖住时不打开；只有描边的图形盖不住', async () => {
  for (const [fill, expected] of [['solid', []], ['none', [A]]]) {
    const f = await linkFixture({ commands: [create('text', { autoSize: true, w: 300 }), { type: 'create_shape', id: 'shape:over', shapeType: 'geo', x: 150, y: 150, props: { w: 300, h: 150, fill } }] })
    try { await f.tap(f.at()); assert.deepEqual(f.opened, expected, fill) } finally { f.close() }
  }
})

test('空心图形里的链接文字也能点开', async () => {
  const f = await linkFixture({ commands: [create('geo', { w: 300, h: 200, fill: 'none' })] })
  try { await f.tap(f.at()); assert.deepEqual(f.opened, [A]) } finally { f.close() }
})

test('不能打开的地址和看不见的文字：点了没有动作', async () => {
  for (const [label, commands] of [
    ...['javascript:alert(1)', 'data:text/html,x', 'file:///etc/x', 'ftp://example.invalid/x', '/relative', ''].map(href => [href, [create('text', { autoSize: true, w: 300, richText: doc(p(t('aa '), t('LINK', { type: 'link', attrs: { href } }), t(' bb'))) })]]),
    ['透明', [create('text', { autoSize: true, w: 300 }), { type: 'update', id: 'shape:it', changes: { opacity: 0 } }]],
  ]) {
    const f = await linkFixture({ commands })
    try { await f.tap(f.at()); assert.deepEqual(f.opened, [], label) } finally { f.close() }
  }
})

test('悬停在链接上指针变手形，移开或换到不能打开的地址变回去', async () => {
  const f = await linkFixture()
  try {
    const point = f.at(), cursor = () => f.interaction.state.get().handleCursor
    f.pointer('move', point.x, point.y, { buttons: 0 }); assert.equal(cursor(), 'pointer')
    f.pointer('move', f.at('shape:it', -.4).x, point.y, { buttons: 0 }); assert.equal(cursor(), null)
    f.pointer('move', point.x, point.y, { buttons: 0 }); f.interaction.setTool('hand'); assert.equal(cursor(), null)
  } finally { f.close() }
})

test('宿主没有打开链接的接口时照常选中', async () => {
  const f = await creationFixture({ commands: [create('text', { autoSize: true, w: 300 })] })
  try {
    await f.click(250, 215)
    assert.deepEqual(f.interaction.state.get().selectedIds, ['shape:it'])
    assert.ok(pageToShapePoint(f.current(), 'shape:it', { x: 250, y: 215 }))
  } finally { f.close() }
})
