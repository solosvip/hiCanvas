import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { creationFixture } from './creation-test-fixture.mjs'

const geo = (id, x, y, rest = {}) => ({ type: 'create_shape', id: `shape:${id}`, shapeType: 'geo', x, y, ...rest, props: { w: 160, h: 120, fill: 'solid', ...rest.props } })
const arrow = (id, x, y, w = 200) => ({ type: 'create_shape', id: `shape:${id}`, shapeType: 'arrow', x, y, props: { start: { x: 0, y: 0 }, end: { x: w, y: 0 } } })
const bind = (id, target, props) => ({ type: 'put', record: { id: `binding:${id}`, typeName: 'binding', type: 'arrow', fromId: `shape:${id}`, toId: `shape:${target}`, meta: {}, props: { terminal: 'end', normalizedAnchor: { x: .5, y: .5 }, isExact: false, isPrecise: false, snap: 'none', ...props } } })
const frame = (id, x, y, w, h, rest) => ({ type: 'create_shape', id: `shape:${id}`, shapeType: 'frame', x, y, props: { w, h, name: '' }, ...rest })
async function fixture(...commands) {
  const f = await creationFixture({ commands }), state = () => f.interaction.state.get(), of = kind => state().overlays.find(item => item.kind === kind) || null, hints = () => of('hints')
  return { ...f, state, of, hints, target: () => hints()?.targetId || null, drop: () => hints()?.frameId || null, arrow: () => hints()?.arrowId || null, marks: () => Boolean(hints()?.marks), drag: (x, y, extra) => f.pointer('move', x, y, extra), tool: id => f.interaction.setTool(id), choose: async (x, y, extra) => { await f.click(x, y, extra); f.pointer('move', 20, 20) } }
}

test('箭头工具停在能连的东西上就描它，离开、换工具、按 Ctrl、手指都不描', async () => {
  const f = await fixture(geo('a', 300, 200), geo('b', 600, 200, { props: { fill: 'none' } }), { type: 'create_shape', id: 'shape:line', shapeType: 'line', x: 300, y: 500, props: { points: { a1: { id: 'a1', index: 'a1', x: 0, y: 0 }, a2: { id: 'a2', index: 'a2', x: 200, y: 0 } } } }, geo('locked', 900, 200), { type: 'toggle_lock', ids: ['shape:locked'] })
  try {
    f.pointer('move', 380, 260); assert.equal(f.hints(), null, '选择工具'); f.tool('arrow'); assert.equal(f.target(), 'shape:a', '换到箭头工具时指针就在上面')
    for (const [x, y, id] of [[460, 260, 'shape:a'], [461, 260, null], [680, 260, 'shape:b'], [400, 500, 'shape:line'], [400, 509, null], [980, 260, null], [100, 100, null]]) { f.pointer('move', x, y); assert.equal(f.target(), id, `${x},${y}`) }
    f.pointer('move', 380, 260); const kept = f.hints(); f.pointer('move', 390, 262); assert.equal(f.hints(), kept, '没变就是同一份'); assert.ok(Object.isFrozen(kept))
    f.key('Control', { ctrlKey: true }); assert.equal(f.target(), null); f.key('Control', {}, 'key_up'); assert.equal(f.target(), 'shape:a')
    for (const extra of [{ shiftKey: true }, { altKey: true }]) { f.pointer('move', 380, 260, extra); assert.equal(f.target(), 'shape:a', JSON.stringify(extra)) }
    f.interaction.setCamera({ x: 400, y: 0, z: 1 }); assert.equal(f.target(), null, '画板移走'); f.interaction.setCamera({ x: 0, y: 0, z: 1 }); assert.equal(f.target(), 'shape:a')
    await f.remote([{ type: 'delete', ids: ['shape:a'] }]); assert.equal(f.target(), null, '目标被别处删掉')
    f.pointer('move', 680, 260); assert.equal(f.target(), 'shape:b'); f.pointer('leave', 0, 0); assert.equal(f.target(), null, '离开画板'); f.key('Control', { ctrlKey: true }); f.key('Control', {}, 'key_up'); assert.equal(f.target(), null, '离开以后按键也不描')
    f.pointer('move', 680, 260); f.key('Control', { ctrlKey: true }); f.interaction.setCamera({ x: 0, y: 1, z: 1 }); assert.equal(f.target(), null, '按着 Ctrl 移画板'); f.key('Control', {}, 'key_up'); assert.equal(f.target(), 'shape:b'); f.interaction.setCamera({ x: 0, y: 0, z: 1 }); f.tool('hand'); assert.equal(f.target(), null, '换成别的工具，指针没动'); f.tool('arrow'); assert.equal(f.target(), 'shape:b'); f.tool('select'); assert.equal(f.hints(), null); f.tool('arrow'); f.pointer('move', 680, 260, { pointerType: 'touch' }); assert.equal(f.target(), null, '手指不悬停'); f.tool('line'); f.pointer('move', 680, 260); assert.equal(f.hints(), null, '线条工具')
  } finally { f.close() }
})

test('画箭头时描当前这一头的目标，放下、取消就收；编组描指针下的那个成员', async () => {
  const f = await fixture(geo('a', 300, 200), geo('b', 600, 260), geo('g1', 100, 500, { props: { w: 60, h: 60 } }), geo('g2', 300, 600, { props: { w: 60, h: 60 } }), { type: 'group_shapes', ids: ['shape:g1', 'shape:g2'], groupId: 'shape:g' })
  try {
    f.tool('arrow'); f.pointer('down', 380, 260); assert.equal(f.target(), 'shape:a', '按下'); f.drag(392, 264); assert.equal(f.target(), 'shape:a'); f.drag(520, 280); assert.equal(f.target(), null); assert.deepEqual([f.arrow() !== null, f.marks()], [true, true]); f.drag(640, 300); assert.equal(f.target(), 'shape:b')
    f.key('Control', { ctrlKey: true }); assert.equal(f.target(), null, '按着 Ctrl'); f.key('Control', {}, 'key_up'); assert.equal(f.target(), 'shape:b'); f.pointer('leave', 640, 300); assert.equal(f.target(), 'shape:b', '拖着离开画板'); f.drag(640, 300); f.pointer('leave', 640, 300); f.key('Escape'); assert.equal(f.target(), null); await f.pointer('up', 640, 300)
    f.tool('arrow'); f.pointer('down', 380, 260); f.drag(400, 264); f.drag(640, 300); await f.pointer('up', 640, 300); assert.equal(f.target(), null, '放下'); assert.equal(f.state().toolId, 'select')
    f.tool('arrow'); f.pointer('move', 130, 530); assert.equal(f.target(), 'shape:g1'); f.pointer('move', 230, 580); assert.equal(f.target(), null, '组的空隙')
  } finally { f.close() }
})

test('按住或拖箭头的一头时描它的目标；拖中点、箭身、线条的点都不描', async () => {
  const f = await fixture(geo('a', 300, 200), arrow('r', 520, 500), bind('r', 'a', { terminal: 'start' })), tip = id => f.of('connection').handles.find(handle => handle.id === id)
  try {
    await f.choose(600, 415); const end = tip('end'); f.pointer('down', end.x, end.y); assert.equal(f.target(), null, '空着的一头'); f.drag(700, 480); f.drag(400, 260); assert.equal(f.target(), 'shape:a'); f.drag(900, 700); assert.equal(f.target(), null); f.drag(400, 260); f.pointer('leave', 400, 260); f.key('Escape'); assert.equal(f.target(), null, '在外面取消'); await f.pointer('up', 900, 700)
    const start = tip('start'); f.pointer('down', start.x, start.y); assert.equal(f.target(), 'shape:a', '点在目标里面的锚点上'); await f.remote([{ type: 'toggle_lock', ids: ['shape:a'] }]); assert.equal(f.target(), null, '按着的时候别处锁上了'); await f.remote([{ type: 'toggle_lock', ids: ['shape:a'] }]); f.key('Escape'); await f.pointer('up', start.x, start.y)
    f.pointer('down', end.x, end.y); f.drag(700, 480); f.drag(400, 260); await f.pointer('up', 400, 260); assert.equal(f.target(), null, '放下')
  } finally { f.close() }
  const g = await fixture(geo('a', 300, 200), arrow('r', 320, 260, 400))
  try { await g.choose(600, 260); const middle = g.of('connection').handles.find(handle => handle.id === 'middle'); g.pointer('down', 320, 260); assert.equal(g.target(), null, '压在上面、没连着的，按住不描'); g.drag(328, 262); assert.equal(g.target(), 'shape:a', '拖了就描'); await g.remote([{ type: 'toggle_lock', ids: ['shape:a'] }]); assert.equal(g.target(), null, '别处锁上了'); g.key('Escape'); assert.equal(g.target(), null); await g.pointer('up', 320, 260); await g.remote([{ type: 'toggle_lock', ids: ['shape:a'] }]); g.pointer('down', middle.x, middle.y); g.drag(middle.x, middle.y - 20); assert.equal(g.target(), null, '中点'); g.key('Escape'); await g.pointer('up', middle.x, middle.y); await g.remote([{ type: 'update', id: 'shape:a', changes: { x: middle.x - 80 } }]); g.pointer('down', middle.x, middle.y); assert.equal(g.target(), null, '中点压在东西上'); g.key('Escape'); await g.pointer('up', middle.x, middle.y) } finally { g.close() }
})

test('虚线：只给单选的绑定箭头；静止、按住点、移动时有，按住箭身、打字、别的工具、多选没有；记号只在移动时', async () => {
  const f = await fixture(geo('a', 500, 200), arrow('r', 200, 260), bind('r', 'a'), arrow('free', 200, 600)), say = () => [f.arrow(), f.marks()]
  try {
    f.pointer('move', 260, 260); assert.equal(f.hints(), null, '只悬停'); await f.choose(260, 600); assert.equal(f.hints(), null, '没有绑定'); await f.choose(260, 260); assert.deepEqual(say(), ['shape:r', false]); await f.choose(260, 600, { shiftKey: true }); assert.equal(f.hints(), null, '多选'); f.key('Escape'); await f.choose(260, 260)
    f.pointer('down', 260, 260); assert.equal(f.hints(), null, '按住箭身'); f.drag(260, 280); assert.deepEqual(say(), ['shape:r', true], '移动'); f.key('Escape'); await f.pointer('up', 260, 280)
    f.pointer('down', 200, 260); assert.deepEqual(say(), ['shape:r', false], '按住端点'); f.drag(180, 280); assert.deepEqual(say(), ['shape:r', true], '拖端点'); f.key('Escape'); await f.pointer('up', 180, 280); assert.deepEqual(say(), ['shape:r', false])
    for (const tool of ['hand', 'draw', 'arrow']) { f.tool(tool); f.pointer('move', 20, 20); assert.equal(f.arrow(), null, tool) } f.tool('select'); assert.equal(f.arrow(), 'shape:r')
    f.key('Enter'); assert.equal(f.state().textEditing?.id, 'shape:r'); assert.equal(f.hints(), null, '打字'); f.key('Escape'); await new Promise(resolve => setTimeout(resolve))
    f.pointer('down', 60, 700); f.drag(70, 710); f.drag(420, 180); assert.equal(f.state().mode, 'marquee'); assert.equal(f.hints(), null, '框选'); f.key('Escape'); await f.pointer('up', 420, 180)
    await f.choose(260, 260); await f.remote([{ type: 'delete', ids: ['binding:r'] }]); assert.equal(f.hints(), null, '绑定没了')
  } finally { f.close() }
})

test('要放进去的画框：真的放进去那一刻起，离开就收；在自己的画框里移动没有，出去再回来有；只描最里面的，锁定的不描', async () => {
  const f = await fixture(frame('F', 400, 200, 300, 240), frame('I', 60, 120, 120, 100, { parentId: 'shape:F' }), geo('a', 200, 260, { props: { w: 60, h: 60 } }), frame('L', 800, 200, 200, 200), { type: 'toggle_lock', ids: ['shape:L'] })
  try {
    f.pointer('down', 230, 290); f.drag(260, 290); assert.equal(f.hints(), null); f.drag(399, 290); assert.equal(f.hints(), null, '差一像素'); f.drag(401, 290); assert.equal(f.drop(), 'shape:F'); f.drag(660, 240); assert.equal(f.drop(), 'shape:F'); f.drag(500, 360); assert.equal(f.drop(), 'shape:I'); f.drag(900, 300); assert.equal(f.hints(), null, '锁定的'); f.drag(660, 240); assert.equal(f.drop(), 'shape:F'); await f.pointer('up', 660, 240); assert.equal(f.hints(), null, '放下')
    f.pointer('down', 660, 240); f.drag(650, 260); assert.equal(f.hints(), null, '在自己的画框里'); f.drag(900, 600); assert.equal(f.hints(), null, '出去'); f.drag(660, 260); assert.equal(f.drop(), 'shape:F', '回来'); f.key('Escape'); assert.equal(f.hints(), null, '取消'); await f.pointer('up', 660, 260)
  } finally { f.close() }
})

test('正在里面的组：外框按组自己的坐标，跟着成员变；换工具、移动、打字都在，出了组就没有', async () => {
  const f = await fixture(geo('a', 300, 200, { props: { w: 80, h: 60 } }), geo('b', 460, 320, { props: { w: 80, h: 60 } }), { type: 'group_shapes', ids: ['shape:a', 'shape:b'], groupId: 'shape:g' })
  const box = () => f.of('focused-group')?.bounds || null
  try {
    assert.equal(box(), null); await f.click(340, 230); assert.equal(box(), null, '只选中组'); f.wait(); await f.click(340, 230); assert.equal(f.state().focusedGroupId, 'shape:g'); assert.deepEqual(box(), { x: 0, y: 0, w: 240, h: 180 }); const kept = f.of('focused-group')
    f.pointer('move', 350, 240); assert.equal(f.of('focused-group'), kept, '没变就是同一份'); f.tool('draw'); assert.deepEqual(box(), kept.bounds); f.tool('select')
    f.pointer('down', 340, 230); f.drag(350, 240); f.drag(360, 250); assert.ok(box().w < 240 && box().h < 180, '成员移动时跟着'); f.key('Escape'); await f.pointer('up', 360, 250); assert.deepEqual(box(), kept.bounds)
    await f.remote([{ type: 'update', id: 'shape:g', changes: { rotation: .6, x: 900 } }]); const { x, y, w, h } = box(); assert.deepEqual([x, y, w, h].map(value => Math.round(value * 1e6) / 1e6 + 0), [0, 0, 240, 180], '组转了、挪了，自己坐标里不变')
    f.key('Escape'); f.key('Escape'); assert.equal(box(), null)
  } finally { f.close() }
})
