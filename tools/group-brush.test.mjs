import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { selectionFixture } from './selection-fixture.mjs'

// Selecting by a box or a line from inside a group, as the isolated legacy app does it
// (#293, 2026-12-01, N13-N14). a and b are grouped as g; z is outside; c joins g in o.
const geo = (id, x, y, w, h, extra = {}) => ({ type: 'create_shape', id: `shape:${id}`, shapeType: 'geo', x, y, props: { w, h, fill: 'solid' }, ...extra })
const group = (id, ids) => ({ type: 'group_shapes', groupId: `shape:${id}`, ids: ids.map(id => `shape:${id}`) })
const a = geo('a', 300, 200, 120, 100), b = geo('b', 460, 200, 120, 100), z = geo('z', 700, 500, 80, 80), c = geo('c', 300, 360, 120, 80)
const flat = [a, b, z, group('g', ['a', 'b'])], nested = [a, b, c, z, group('g', ['a', 'b']), group('o', ['g', 'c'])]
const framed = [{ type: 'create_shape', id: 'shape:f', shapeType: 'frame', x: 200, y: 100, props: { w: 700, h: 520, name: 'f' } }, geo('a', 100, 100, 120, 100, { parentId: 'shape:f' }), geo('b', 260, 100, 120, 100, { parentId: 'shape:f' }), geo('y', 320, 300, 80, 80, { parentId: 'shape:f' }), z, group('g', ['a', 'b'])]
const name = id => id.replace('shape:', '').replace('page:page', 'page')
const seen = f => [f.selected().map(name).sort().join(','), `@${name(f.state().focusedGroupId)}`].filter(Boolean).join(' ')
const keys = { shift: { shiftKey: true }, command: { metaKey: true }, line: { altKey: true }, 'shift line': { shiftKey: true, altKey: true } }

// From a, reached by clicking it as often as there are groups around it; the press is on nothing.
async function drag(board, path, { held, from = [360, 250], depth = 2, escape } = {}) {
  const f = await selectionFixture(board)
  try {
    for (let i = 0; from && i < depth; i++) await f.click(...from)
    const extra = keys[held] || {}, steps = [seen(f)]
    f.pointer('down', ...path[0], extra)
    for (const point of path.slice(1)) { f.pointer('move', ...point, extra); steps.push(seen(f)) }
    if (escape) { f.input({ type: 'key_down', key: 'Escape' }); steps.push(`Esc ${seen(f)}`) }
    await f.pointer('up', ...path.at(-1), extra); steps.push(`up ${seen(f)}`)
    return steps.join(' | ')
  } finally { f.close() }
}
const toB = [[640, 440], [630, 430], [520, 250]], toZ = [[640, 440], [650, 450], [760, 560]], toBZ = [[560, 180], [570, 190], [760, 560]]

test('组里框选：只碰到组里的还在组里；碰到组外的离开组，松手时碰到的组员算整个组', async () => {
  for (const [what, board, path, expected] of [
    ['只碰 b', flat, toB, 'a @g | @g | b @g | up b @g'],
    ['只碰 z', flat, toZ, 'a @g | @g | z @page | up z @page'],
    ['b 和 z', flat, toBZ, 'a @g | @g | b,z @page | up g,z @page'],
    ['a 和 z', flat, [[280, 180], [290, 190], [760, 560]], 'a @g | @g | a,b,z @page | up g,z @page'],
    ['碰 z 再退回空处', flat, [...toZ, [645, 445]], 'a @g | @g | z @page | @page | up @page'],
    ['碰 z 再退回只碰 b', flat, [...toZ, [520, 250]], 'a @g | @g | z @page | g @page | up g @page'],
  ]) assert.equal(await drag(board, path), expected, what)
})

test('组里框选按 Esc：没按 Command 是什么都不选，留在当时那层；按着 Command 回到原来选的成员、回到组里', async () => {
  assert.equal(await drag(flat, toZ, { escape: true }), 'a @g | @g | z @page | Esc @page | up @page')
  assert.equal(await drag(flat, toB, { escape: true }), 'a @g | @g | b @g | Esc @g | up @g')
  assert.equal(await drag(flat, [...toZ, [800, 600]], { held: 'command', escape: true }), 'a @g | @g | @g | z @page | Esc a @g | up a @g')
})

test('组里框选加 Shift：原来选的成员留着，和组外的一起；整个组都选上时只留组', async () => {
  assert.equal(await drag(flat, toZ, { held: 'shift' }), 'a @g | a @g | a,z @page | up a,z @page')
  assert.equal(await drag(flat, toB, { held: 'shift' }), 'a @g | a @g | a,b @g | up a,b @g')
  assert.equal(await drag(flat, toBZ, { held: 'shift' }), 'a @g | a @g | a,b,z @page | up g,z @page')
})

test('组里按住 Command 框选：完全圈住才算，圈住的组员离开组以后算整个组', async () => {
  assert.equal(await drag(flat, [[640, 440], [650, 450], [740, 540]], { held: 'command' }), 'a @g | @g | @g | up @g')
  assert.equal(await drag(flat, [...toZ, [800, 600]], { held: 'command' }), 'a @g | @g | @g | z @page | up z @page')
  assert.equal(await drag(flat, [[450, 180], [460, 190], [800, 600]], { held: 'command' }), 'a @g | @g | b,z @page | up g,z @page')
})

test('组里涂抹：碰到的组员留着，和组外的一起；离开组以后再碰到的组员算整个组', async () => {
  assert.equal(await drag(flat, [[640, 440], [650, 450], [740, 540]], { held: 'line' }), 'a @g | @g | z @page | up z @page')
  assert.equal(await drag(flat, [[640, 440], [620, 420], [520, 250], [700, 260], [740, 540]], { held: 'line' }), 'a @g | @g | b @g | b @g | b,z @page | up b,z @page')
  assert.equal(await drag(flat, [[640, 440], [620, 420], [520, 250]], { held: 'line' }), 'a @g | @g | b @g | up b @g')
  assert.equal(await drag(flat, [[640, 440], [650, 450], [740, 540]], { held: 'shift line' }), 'a @g | a @g | a,z @page | up a,z @page')
  assert.equal(await drag(flat, [[640, 440], [650, 450], [740, 540], [600, 400], [360, 250]], { held: 'line' }), 'a @g | @g | z @page | z @page | g,z @page | up g,z @page')
})

test('组里套组：碰到外层组里的到外层那层，碰到最外面的回到画板', async () => {
  const deep = { depth: 3 }
  assert.equal(await drag(nested, [[640, 440], [630, 430], [400, 400]], deep), 'a @g | @g | c @o | up c @o')
  assert.equal(await drag(nested, toZ, deep), 'a @g | @g | z @page | up z @page')
  assert.equal(await drag(nested, [[640, 440], [630, 430], [400, 250]], deep), 'a @g | @g | a,b,c @o | up c,g @o')
  assert.equal(await drag(nested, toB, deep), 'a @g | @g | b @g | up b @g')
  // A line counts what it crosses as a box does (the box was read; a line across c was not).
  assert.equal(await drag(nested, [[640, 440], [620, 420], [360, 400]], { ...deep, held: 'line' }), 'a @g | @g | c @o | up c @o')
})

test('套组只进到外层（选着里层的组）：碰到里层组员算里层整个组', async () => {
  const entered = async (path, held) => {
    const f = await selectionFixture(nested)
    try {
      await f.enter(360, 250)
      assert.equal(seen(f), 'g @o')
      f.pointer('down', ...path[0], keys[held] || {}); for (const p of path.slice(1)) f.pointer('move', ...p, keys[held] || {})
      await f.pointer('up', ...path.at(-1), keys[held] || {}); return seen(f)
    } finally { f.close() }
  }
  assert.equal(await entered(toZ), 'z @page')
  assert.equal(await entered(toB), 'g @o')
  assert.equal(await entered([[450, 180], [460, 190], [600, 320]], 'command'), 'g @o')
  assert.equal(await entered([[640, 440], [620, 420], [520, 250]], 'line'), 'g @o')
})

test('画框里的组：碰到画框里组外的、画框外的都回到画板', async () => {
  assert.equal(await drag(framed, [[640, 440], [630, 450], [560, 520]]), 'a @g | @g | y @page | up y @page')
  assert.equal(await drag(framed, [[860, 650], [850, 640], [760, 560]]), 'a @g | @g | z @page | up z @page')
  assert.equal(await drag(framed, [[640, 440], [630, 430], [520, 250], [560, 520]]), 'a @g | @g | b,y @page | y @page | up y @page')
})

test('没进组时按住 Command：圈住组里一个成员就是整个组，套组是最外层；组里的空隙不算', async () => {
  assert.equal(await drag(flat, [[450, 180], [460, 190], [600, 320]], { held: 'command', from: null }), '@page | @page | g @page | up g @page')
  assert.equal(await drag(flat, [[280, 180], [290, 190], [600, 320]], { held: 'command', from: null }), '@page | @page | g @page | up g @page')
  assert.equal(await drag(flat, [[440, 330], [440, 320], [440, 250]], { from: null }), '@page | @page | @page | up @page')
  assert.equal(await drag(nested, [[280, 340], [290, 350], [440, 460]], { held: 'command', from: null }), '@page | @page | o @page | up o @page')
  assert.equal(await drag(nested, [[450, 180], [460, 190], [600, 320]], { held: 'command', from: null }), '@page | @page | o @page | up o @page')
  assert.equal(await drag(flat, [[280, 180], [290, 190], [440, 320]], { held: 'command', from: [520, 250] }), 'b @g | @g | a @g | up a @g')
})

test('锁住的、看不见的不被框到也不被涂抹到；画框不算一层，画框外面的组才算', async () => {
  const locked = [a, b, z, geo('l', 640, 380, 40, 40), geo('h', 560, 420, 40, 40), group('g', ['a', 'b']), { type: 'update', id: 'shape:l', changes: { isLocked: true } }, { type: 'update', id: 'shape:h', changes: { opacity: 0 } }]
  assert.equal(await drag(locked, [[700, 360], [690, 370], [540, 450]]), 'a @g | @g | @g | up @g')
  assert.equal(await drag(locked, [[700, 360], [690, 370], [540, 450]], { held: 'line' }), 'a @g | @g | @g | up @g')
  const inFrame = [{ type: 'create_shape', id: 'shape:f', shapeType: 'frame', x: 300, y: 200, props: { w: 300, h: 200, name: 'f' } }, geo('y', 40, 40, 80, 60, { parentId: 'shape:f' }), geo('w', 700, 220, 80, 80), z, group('G', ['f', 'w'])]
  assert.equal(await drag(inFrame, [[650, 450], [640, 440], [360, 270]], { from: [740, 260] }), 'w @G | @G | y @G | up y @G')
})
