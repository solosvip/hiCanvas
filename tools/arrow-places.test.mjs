import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { creationFixture } from './creation-test-fixture.mjs'
import { name } from './words-fixture.mjs'
import { createConnectionContext, getConnectionGeometry } from '../renderer/geometry.js'
import { createPace } from '../engine/interaction/pointer-pace.js'
import { landing } from '../engine/interaction/landing.js'

// Where on an object an arrow's end is put, and from when. Every expectation was read
// from the isolated legacy editor with native input, 2026-12-01 (L03-L13), except
// where "on purpose" says otherwise.
const create = (id, shapeType, x, y, props = {}, extra = {}) => ({ type: 'create_shape', id: `shape:${id}`, shapeType, x, y, props, ...extra })
const geo = (id, x, y, w, h, props) => create(id, 'geo', x, y, { w, h, dash: 'solid', fill: 'solid', size: 'm', ...props })
const B = geo('b', 400, 200, 200, 160), C = geo('c', 700, 200, 100, 100), beside = geo('c', 600, 200, 100, 100)
const line = create('b', 'line', 400, 280, { dash: 'solid', size: 'm', points: { a1: { id: 'a1', index: 'a1', x: 0, y: 0 }, a2: { id: 'a2', index: 'a2', x: 160, y: 0 } } })
const arrow = (props, x = 200, y = 620, w = 40, h = 0) => create('x', 'arrow', x, y, { dash: 'solid', size: 'm', bend: 0, start: { x: 0, y: 0 }, end: { x: w, y: h }, ...props })
const bind = (terminal, to, x, y, props) => ({ type: 'put', record: { id: `binding:${terminal}`, typeName: 'binding', type: 'arrow', fromId: 'shape:x', toId: `shape:${to}`, meta: {}, props: { terminal, normalizedAnchor: { x, y }, isPrecise: true, isExact: false, snap: 'none', ...props } } })
const loose = { isPrecise: false, snap: 'center' }
const round = value => Math.round(value * 1e4) / 1e4
const look = binding => { if (!binding) return '-'; const { normalizedAnchor: { x, y }, isPrecise, isExact, snap } = binding.props; return `${name(binding.toId)} ${round(x)},${round(y)}${isPrecise ? ' precise' : ''}${isExact ? ' exact' : ''} ${snap}` }
const centre = 'b 0.5,0.5 center'
const recordsOf = f => f.session.store.allRecords(), endOf = (f, terminal) => look(recordsOf(f).find(record => record.typeName === 'binding' && record.props.terminal === terminal))

// The arrow is the last of what Tab goes through: nothing is over it.
function pick(f) { f.interaction.select('all'); for (let i = 0; i < 4 && f.interaction.state.get().selectedIds.join() !== 'shape:x'; i++) f.interaction.select('next'); assert.deepEqual(f.interaction.state.get().selectedIds, ['shape:x']) }
// One end dragged: [x, y, how many ms after the last, where it is held then, more].
// A wait without a place lets that time pass with the pointer still, frame by frame.
// `own`: heard of late, after those frames; it happened so many ms after the last move.
async function drag(commands, steps, { terminal = 'end', held = 0, z = 1, ...options } = {}) {
  const f = await creationFixture({ commands, ...options }), state = () => f.interaction.state.get()
  let time = 1e5, moved = time, at
  const input = (type, x, y, extra) => { at = [x, y]; f.pointer(type, x, y, { time, ...extra }) }
  const frames = ms => { for (let left = ms; left > 0; left -= 20) { time += Math.min(20, left); f.interaction.dispatch({ type: 'frame', time }) } }
  try {
    f.interaction.setTool('select'); pick(f); f.interaction.setCamera({ x: 300 / z - 300, y: 200 / z - 200, z })
    const tip = state().overlays.find(item => item.kind === 'connection').handles.find(handle => handle.id === terminal), x = 300 + (tip.x - 300) * z, y = 200 + (tip.y - 200) * z
    input('move', x, y, { buttons: 0 }); input('down', x, y); frames(held)
    const read = () => endOf(f, terminal), other = () => endOf(f, terminal === 'end' ? 'start' : 'end')
    for (const [step, expected, why = ''] of steps) {
      if (typeof step === 'number') frames(step)
      else {
        const [x, y, after = 1, { own, ...extra } = {}] = step; time += after; moved = own ? moved + own : time
        input('move', x, y, { ...(own && { eventTime: moved }), ...extra })
      }
      if (typeof expected === 'function') expected({ ...f, read, other, state, frames }); else if (expected !== undefined) assert.equal(read(), expected, `${why} ${at} ${step}`)
    }
    return { time: () => time, f }
  } finally { f.close() }
}
// So many pixels a millisecond, every 8 of them.
const run = (from, to, speed, y = 250) => { const steps = []; for (let x = from; x < to; x += speed * 8) steps.push([[x, y, 8]]); return steps }

test('走得多快：每毫秒不到半个像素，碰上就是那一点；更快先连对象，0.32 秒以后才是那一点，停不停都一样', async () => {
  for (const kind of ['arc', 'elbow']) for (const z of [.5, 1, 2]) {
    const big = geo('b', 400, 200, 400 / z, 400 / z), X = arrow({ kind }, 300 - 60 / z, 200 + 100 / z, 20 / z), edge = 300 + 100 * z, into = speed => [...run(edge - 120, edge + 1, speed, 300), [[edge + 3, 300, 3 / speed]]], anchorX = x => round((x - edge) / 400)
    for (const speed of [.1, .3, .45]) await drag([big, X], [...into(speed), [[edge + 5, 300, 2 / speed], kind === 'elbow' ? 'b 0,0.25 precise edge' : `b ${anchorX(edge + 5)},0.25 precise none`, `${kind} z${z} ${speed}`]], { z })
    for (const speed of [.55, 1, 3]) await drag([big, X], [...into(speed), [[edge + 40, 300, 20], centre, `${kind} z${z} ${speed}`], [200, centre], [[edge + 44, 300, 10], centre, '慢下来也还不算'], [140, `b ${anchorX(edge + 44)},0.25 precise none`]], { z })
  }
  // From the first moment on it: 319 ms, and 320.
  const enter = [[300, 420], undefined], on = [[430, 230], centre]
  await drag([B, arrow()], [enter, on, [319, centre], [1, 'b 0.15,0.1875 precise none']]); await drag([B, arrow()], [enter, on, [[500, 300, 160], centre], [[440, 240, 159], centre], [[441, 240, 1], 'b 0.205,0.25 precise none']])
})

test('画面卡住一下，补送来的几下移动照它们自己的时间算快慢：慢着过去还是那一点，快着过去还是先连对象（#752）', async () => {
  // Quick onto the one, on over it at one pace, and a stall of 80 ms just before the other: the frames
  // are done first, then the moves that waited come in at once. The last of them is on the other.
  const over = (speed, late) => {
    const steps = [], step = speed * 8, last = 602 - step * late
    for (let x = last - step * 18; x < last - .01; x += step) steps.push([[x, 250, 8]])
    for (let i = 1; i < late; i++) steps.push([[last + step * i, 250, 0, { own: 8 }]])
    return [[[300, 420]], [[last - step * 18, 250, 1], centre], ...steps.slice(0, 18), [[last, 250, 8]], [80, centre], ...steps.slice(18)]
  }
  await drag([B, beside, arrow()], [...over(.45, 8), [[602, 250, 0, { own: 8 }], 'c 0.02,0.5 precise none', '慢着过去']])
  await drag([B, beside, arrow()], [...over(1, 1), [[602, 250, 0, { own: 8 }], 'c 0.5,0.5 center', '快着过去']])
})

test('只在还要等的时候要下一帧；从旁边慢慢进去也按按下的地方算快慢', async () => {
  const needs = value => ({ state }) => assert.equal(state().needsFrame, value, `${value}`)
  await drag([B, arrow()], [[[300, 420]], [1, needs(false)], [[430, 230], centre], [1, needs(true)], [317, needs(true)], [2, needs(false)], [[440, 240], 'b 0.2,0.25 precise none'], [1, needs(false)], [[300, 420], '-'], [1, needs(false)], [[430, 230, 10, { altKey: true }], 'b 0.15,0.1875 precise exact none'], [1, needs(true)]])
  await drag([B, arrow({}, 300, 250, 93)], [[[394, 250, 8]], [[396, 250, 8]], [[398, 250, 8]], [[400, 250, 8]], [[402, 250, 8], 'b 0.01,0.3125 precise none']])
})

test('换到别的对象上、离开再回来重新看；原来就连着那一点的不用等，连着对象的从拖动起算', async () => {
  const on = [[430, 230], centre], dwelt = [on, [320, 'b 0.15,0.1875 precise none']]
  for (const c of [beside, C]) {
    await drag([B, c, arrow()], [[[300, 420]], ...dwelt, [[720, 230, 1], c === beside ? '-' : 'c 0.5,0.5 center']])
    await drag([B, c, arrow()], [[[300, 420]], ...dwelt, ...run(430, c === beside ? 602 : 702, 1), [[c === beside ? 620 : 720, 250, 16], 'c 0.5,0.5 center', '从那一点快着过去'], [320, 'c 0.2,0.5 precise none']])
    await drag([B, c, arrow()], [[[300, 420]], on, ...run(430, c === beside ? 602 : 702, .3), [[c === beside ? 620 : 720, 250, 60], 'c 0.2,0.5 precise none', '慢着过去']])
  }
  await drag([B, arrow()], [[[300, 420]], ...dwelt, [[300, 420, 10], '-'], [[430, 230, 10], centre, '出去再快着回来']])
  // A bound end: where its middle is the arrow stops at the edge, and is pulled in.
  const inside = [arrow({}, 200, 280, 100), B], at = [[456, 250], 'b 0.28,0.3125 precise none']
  await drag([...inside, bind('end', 'b', .2, .25)], [at, [[300, 420], '-'], [[456, 250], centre]]); await drag([...inside, beside, bind('end', 'b', .2, .25)], [at, [[620, 220], 'c 0.5,0.5 center']])
  // Pressed and not yet dragged, the time does not count; held half a second, the drag
  // has begun there (#299, N23-N25), and it counts from then.
  for (const held of [0, 450]) await drag([...inside, bind('end', 'b', .5, .5, loose)], [[[456, 250], centre, `按了 ${held}`], [319, centre], [1, 'b 0.28,0.3125 precise none']], { held })
  await drag([...inside, bind('end', 'b', .5, .5, loose)], [[[456, 250], centre, '按住半秒'], [218, centre], [1, 'b 0.28,0.3125 precise none']], { held: 600 })
})

test('按着 Option 就是指针所在的那一点，不吸；松开再看；按 Ctrl、Command 不连，松开重新看', async () => {
  const alt = { altKey: true }, start = [[300, 420]]
  await drag([B, arrow()], [[start[0]], [[430, 230, 1, alt], 'b 0.15,0.1875 precise exact none'], [[502, 282, 1, alt], 'b 0.51,0.5125 precise exact none', '不吸到正中'], [[430, 230, 1], centre, '松开，还没到时候'], [320, 'b 0.15,0.1875 precise none']])
  for (const held of [{ ctrlKey: true }, { metaKey: true }]) await drag([B, arrow()], [[start[0]], [[430, 230], centre], [[432, 230, 10, held], '-'], [[434, 230, 400, held], '-'], [[436, 230, 100], 'b 0.18,0.1875 precise none', '松开时不快']])
})

test('正中间：离它不到短边的 15%（画布单位），最小 4、最大 16 屏幕像素', async () => {
  const settled = [[[300, 420]], [[430, 230]], [320]]
  for (const [w, h, reach] of [[200, 160, 16], [400, 400, 16], [100, 100, 15], [300, 60, 9], [40, 40, 6], [28, 200, 4.2], [20, 20, 4], [8, 200, 4]]) for (const z of [.5, 1, 2]) {
    const target = { bounds: { x: 10, y: 20, w, h }, open: false, lines: [] }, middle = { x: 10 + w / 2, y: 20 + h / 2 }, off = (dx, dy, exact = false) => landing(target, { x: middle.x + dx / z, y: middle.y + dy / z }, { zoom: z, exact })
    for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1], [.6, .8], [-.8, .6]]) {
      assert.deepEqual(off(x * (reach - .01), y * (reach - .01)), { anchor: { x: .5, y: .5 }, snap: 'center' }, `${w}x${h} z${z} ${x},${y}`)
      assert.equal(off(x * (reach + .01), y * (reach + .01)).snap, 'none', `${w}x${h} z${z} ${x},${y}`)
    }
    assert.equal(off(1, 1, true).snap, 'none', 'Option')
  }
  await drag([B, arrow()], [[settled[0][0]], [settled[1][0]], [320], [[515, 280], 'b 0.5,0.5 precise center'], [[516, 280], 'b 0.58,0.5 precise none'], [[500, 265], 'b 0.5,0.5 precise center'], [[500, 264], 'b 0.5,0.4 precise none'], [[488, 270], 'b 0.5,0.5 precise center'], [[488, 269], 'b 0.44,0.4313 precise none']])
  await drag([B, arrow()], [[[300, 420]], [[640, 420]], [320], [[673, 360], 'b 0.4325,0.5 precise none'], [[715, 360], 'b 0.5,0.5 precise center']], { z: 2 })
  await drag([line, arrow()], [[[300, 420]], [[480, 276], 'b 0.5,0 precise edge'], [[482, 276], 'b 0.5125,0 precise edge', '线条不吸']])
})

test('两头在同一个对象上：另一头是那一点，这一头马上也是；锚点一样时终点横向多 0.05', async () => {
  const X = (props, bound = []) => [B, arrow(props), ...bound]
  for (const kind of ['arc', 'elbow']) {
    await drag(X({ kind }, [bind('start', 'b', .8, .8)]), [[[450, 240], 'b 0.25,0.25 precise none', kind], [[500, 281], 'b 0.5,0.5 precise center']])
    await drag(X({ kind }, [bind('start', 'b', .5, .5, loose)]), [[[450, 240], 'b 0.55,0.5 center', kind], [320, 'b 0.25,0.25 precise none'], [[500, 281], 'b 0.55,0.5 precise center']])
    await drag(X({ kind }, [bind('start', 'b', .25, .25)]), [[[450, 240], 'b 0.3,0.25 precise none'], [1, ({ other }) => assert.equal(other(), 'b 0.25,0.25 precise none')], [[451, 241], 'b 0.255,0.2563 precise none'], [[450, 260], 'b 0.25,0.375 precise none', '只有横向一样'], [[460, 240], 'b 0.3,0.25 precise none', '只有纵向一样'], [[450, 240], 'b 0.3,0.25 precise none']])
    await drag([...X({ kind }, [bind('start', 'c', .8, .8)]), C], [[[450, 240], centre, '另一头在别的对象上']])
    // On purpose the end goes back: legacy leaves it there.
    const own = 'b 0.5,0.5 precise center', where = expected => ({ other }) => assert.equal(other(), expected, kind)
    await drag(X({ kind }, [bind('end', 'b', .5, .5, { snap: 'center' })]), [[[450, 240], 'b 0.25,0.25 precise none'], [1, where(own)], [[500, 282], own], [1, where('b 0.55,0.5 precise center')], [[503, 282], own], [1, where('b 0.55,0.5 precise center')], [[450, 240], 'b 0.25,0.25 precise none'], [1, where(own)], [[500, 282], own], [[300, 420], '-'], [1, where(own)]], { terminal: 'start' })
  }
})

// Drawn from a press: over it for so long, held for so long, then along.
const draw = async (commands, { at = [440, 240], over = 0, held = 0, moves = [], wander = false, touch = false }, check) => {
  const f = await creationFixture({ commands })
  let time = 1e5
  const send = (type, [x, y], extra) => f.pointer(type, x, y, { time, ...touch && { pointerType: 'touch' }, ...extra })
  try {
    f.interaction.setTool('arrow')
    if (!touch) { send('move', [300, 420], { buttons: 0 }); time += 1; send('move', at, { buttons: 0 }) }
    if (wander) for (let left = over; left > 0; left -= 20) { time += 20; send('move', [at[0] + left % 40 / 10, at[1]], { buttons: 0 }) } else time += over
    send('down', at); time += held
    for (const [x, y, after = 1] of moves) { time += after; send('move', [x, y]) }
    await check({ ...f, start: () => endOf(f, 'start'), end: () => endOf(f, 'end'), up: () => send('up', moves.at(-1) || at), wait: ms => { time += ms }, go: point => send('move', point), state: () => f.interaction.state.get() })
  } finally { f.close() }
}

test('箭头工具：在对象上待满 0.6 秒，或按住满 0.32 秒再拖，起点就是按下的那一点', async () => {
  const away = { moves: [[300, 300]] }, place = 'b 0.2,0.25 precise none'
  for (const [options, expected] of [[{}, centre], [{ over: 599 }, centre], [{ over: 600 }, place], [{ over: 1000, wander: true }, place], [{ held: 318 }, centre], [{ held: 319 }, place], [{ over: 400, held: 200 }, centre], [{ touch: true }, centre], [{ touch: true, held: 400 }, place]]) await draw([B], { ...away, ...options }, ({ start, end }) => assert.deepEqual([start(), end()], [expected, '-'], JSON.stringify(options)))
  await draw([B], { ...away, over: 700, at: [510, 284] }, ({ start }) => assert.equal(start(), 'b 0.5,0.5 precise center')); await draw([B], { ...away, over: 700, at: [520, 296] }, ({ start }) => assert.equal(start(), 'b 0.6,0.6 precise none'))
  // Pressed only, it holds on to nothing yet, and lets go of nothing to undo.
  await draw([B], { over: 700 }, async ({ start, end, up, state, commits, shapes }) => { assert.deepEqual([start(), end()], ['-', '-']); assert.equal(name(state().bindingTargetId), 'b'); await up(); assert.equal(commits.length, 0); assert.equal(shapes().length, 1) })
  // What was decided when it was first dragged stays.
  await draw([B], { moves: [[448, 248], [300, 300, 1000]] }, ({ start }) => assert.equal(start(), centre))
  // The tool has to be there: a pointer that rested long before it was taken does not count.
  for (const [over, expected] of [[599, centre], [600, place]]) {
    const f = await creationFixture({ commands: [B] })
    try { f.pointer('move', 440, 240, { time: 10, buttons: 0 }); f.key('Shift', { time: 5000 }); f.interaction.setTool('arrow'); f.pointer('down', 440, 240, { time: 5000 + over }); f.pointer('move', 300, 300, { time: 5001 + over }); assert.equal(endOf(f, 'start'), expected, `拿起工具以后 ${over}`) } finally { f.close() }
  }
  // Over something else than what is pressed, and a finger where the mouse was.
  for (const [point, extra, expected] of [[[720, 230], {}, 'c 0.5,0.5 center'], [[440, 240], { pointerType: 'touch', pointerId: 2 }, centre], [[440, 240], {}, place]]) {
    const f = await creationFixture({ commands: [B, C] })
    try { f.interaction.setTool('arrow'); f.pointer('move', 440, 240, { time: 1e5, buttons: 0 }); f.pointer('down', ...point, { time: 1e5 + 900, ...extra }); f.pointer('move', 300, 480, { time: 1e5 + 901, ...extra }); assert.equal(endOf(f, 'start'), expected, `${point} ${extra.pointerType}`) } finally { f.close() }
  }
  // Pressed and dragged with other keys: those of both count for the start.
  const alt = { altKey: true }, ctrl = { ctrlKey: true }, meta = { metaKey: true }, exact = 'b 0.2,0.25 precise exact none'
  for (const [pressed, dragged, expected] of [[{}, {}, place], [alt, {}, exact], [{}, alt, exact], [alt, alt, exact], [{}, ctrl, '-'], [{}, meta, '-'], [meta, {}, '-'], [ctrl, {}, '-'], [alt, meta, '-'], [meta, alt, '-']]) {
    const f = await creationFixture({ commands: [B] })
    try { f.interaction.setTool('arrow'); f.pointer('move', 440, 240, { time: 1e5, buttons: 0 }); f.pointer('down', 440, 240, { time: 1e5 + 900, ...pressed }); f.pointer('move', 300, 300, { time: 1e5 + 901, ...dragged }); assert.equal(endOf(f, 'start'), expected, JSON.stringify([pressed, dragged])); f.pointer('move', 300, 310, { time: 1e5 + 902, ...expected === exact ? {} : alt }); assert.equal(endOf(f, 'start'), expected, '以后再按、再放都不改') } finally { f.close() }
  }
  // The end waits as it does when it is dragged, frame by frame.
  await draw([B, C], { moves: [[650, 420], [720, 230]] }, ({ end, interaction, state }) => { assert.deepEqual([end(), state().needsFrame], ['c 0.5,0.5 center', true]); interaction.dispatch({ type: 'frame', time: 1e5 + 400 }); assert.deepEqual([end(), state().needsFrame], ['c 0.2,0.3 precise none', false]) })
  // The tool stays with the lock on: where the last arrow ended begins afresh too.
  for (const [over, expected] of [[599, centre], [600, place]]) {
    const f = await creationFixture({ commands: [B] })
    try {
      f.interaction.setCreationOptions({ toolLocked: true }); f.interaction.setTool('arrow'); f.pointer('move', 440, 240, { time: 1e5, buttons: 0 }); f.pointer('down', 440, 240, { time: 1e5 + 1 }); f.pointer('move', 300, 300, { time: 1e5 + 100 }); f.pointer('move', 438, 240, { time: 1e5 + 200 }); await f.pointer('up', 440, 240, { time: 1e5 + 300 })
      assert.equal(f.interaction.state.get().toolId, 'arrow'); const before = new Set(recordsOf(f).map(record => record.id)); f.pointer('down', 440, 240, { time: 1e5 + 300 + over }); f.pointer('move', 300, 300, { time: 1e5 + 301 + over }); assert.deepEqual(recordsOf(f).filter(record => record.typeName === 'binding' && !before.has(record.id)).map(look), [expected], `锁着工具 ${over}`)
    } finally { f.close() }
  }
  // Another arrow begins afresh, also where the last one ended.
  await draw([B], { over: 700, moves: [[300, 300], [440, 240]] }, async f => {
    await f.up(); f.interaction.setTool('arrow'); f.pointer('move', 440, 240, { time: 1e5 + 1300, buttons: 0 }); f.pointer('down', 440, 240, { time: 1e5 + 1301 }); f.pointer('move', 300, 300, { time: 1e5 + 1302 })
    const last = recordsOf(f).filter(record => record.typeName === 'binding' && record.props.terminal === 'start' && !Object.hasOwn(f.current().store, record.id)); assert.deepEqual(last.map(look), [centre])
  })
})

test('箭头工具：画在同一个对象里，快着拖两头都先连对象，终点多 0.05；慢着拖终点就是那一点；起点是那一点，终点也是', async () => {
  await draw([B], { moves: [[470, 300]] }, ({ start, end }) => assert.deepEqual([start(), end()], [centre, 'b 0.55,0.5 center']))
  await draw([B], { moves: [[448, 248, 80]] }, ({ start, end }) => assert.deepEqual([start(), end()], [centre, 'b 0.24,0.3 precise none']))
  await draw([B], { over: 700, moves: [[448, 248]] }, ({ start, end }) => assert.deepEqual([start(), end()], ['b 0.2,0.25 precise none', 'b 0.24,0.3 precise none']))
  await draw([B], { over: 700, at: [500, 280], moves: [[505, 283]] }, ({ start, end }) => assert.deepEqual([start(), end()], ['b 0.5,0.5 precise center', 'b 0.55,0.5 precise center']))
  await draw([B, C], { moves: [[470, 300], [650, 300], [720, 230]] }, async ({ start, end, up, commits, session, current }) => {
    assert.deepEqual([start(), end()], [centre, 'c 0.5,0.5 center']); await up(); assert.equal(commits.length, 1)
    await session.undo(); assert.deepEqual(Object.values(current().store).filter(record => record.typeName === 'binding' || record.type === 'arrow'), [])
  })
})

test('一次保存、一次撤销；冲突不动；取消回到原来的样子', async () => {
  const before = [B, arrow(), bind('end', 'b', .5, .5, { snap: 'center' })]
  const cancelled = f => {
    f.pointer('cancel', 500, 282, { time: 1e6 })
    assert.deepEqual([f.read(), f.other(), f.commits.length], ['-', 'b 0.5,0.5 precise center', 0])
  }
  await drag(before, [[[450, 240]], [[500, 282]], [1, ({ other }) => assert.equal(other(), 'b 0.55,0.5 precise center')],
    [1, cancelled]], { terminal: 'start' })
  const f = await creationFixture({ commands: before })
  try {
    pick(f); const tip = f.interaction.state.get().overlays.find(item => item.kind === 'connection').handles.find(handle => handle.id === 'start'); f.pointer('move', tip.x, tip.y, { buttons: 0 }); f.pointer('down', tip.x, tip.y); f.pointer('move', 450, 240); f.pointer('move', 500, 282); await f.pointer('up', 500, 282)
    assert.deepEqual([endOf(f, 'start'), endOf(f, 'end'), f.commits.length], ['b 0.5,0.5 precise center', 'b 0.55,0.5 precise center', 1]); await f.session.undo(); assert.deepEqual([endOf(f, 'start'), endOf(f, 'end')], ['-', 'b 0.5,0.5 precise center'])
  } finally { f.close() }
})

const draws = async (props, binds, from = [200, 280]) => { const f = await creationFixture({ commands: [B, arrow(props, ...from, 100), ...binds] }); try { const snapshot = f.current(), g = getConnectionGeometry(snapshot.store['shape:x'], createConnectionContext(snapshot)); return ['start', 'end'].map(end => [g.terminals[end].x + from[0], g.terminals[end].y + from[1]].map(value => Math.round(value * 100) / 100)) } finally { f.close() } }

test('画在哪：直的、弯的箭头收在外框里 0.1%，折角的不收；两头同一个对象时直的、弯的都照存的画', async () => {
  for (const isExact of [false, true]) for (const [x, y, arc, elbow] of [[0, .5, [400.2, 280], [400, 280]], [.0005, .5, [400.2, 280], [400.1, 280]], [.002, .5, [400.4, 280], [400.4, 280]], [1, .5, [599.8, 280], [600, 280]], [.5, 0, [500, 200.16], [500, 200]], [.5, 1, [500, 359.84], [500, 360]], [0, 0, [400.2, 200.16], [400, 200]], [-.05, .5, [400.2, 280], [390, 280]], [1.2, .5, [599.8, 280], [640, 280]], [.5, -.3, [500, 200.16], [500, 152]], [.5, .5, [500, 280], [500, 280]]]) {
    for (const bend of [0, 40]) assert.deepEqual((await draws({ bend }, [bind('end', 'b', x, y, { isExact })]))[1], arc, `${x},${y}`)
    assert.deepEqual((await draws({ kind: 'elbow' }, [bind('end', 'b', x, y, { isExact })]))[1], elbow, `${x},${y}`)
  }
  for (const [x, y] of [[.2, .25], [0, 0], [.8, .9]]) for (const kind of ['arc', 'elbow']) assert.deepEqual((await draws({ kind }, [bind('end', 'b', x, y, loose)]))[1], [500, 280])
  for (const kind of ['arc', 'elbow']) assert.deepEqual((await draws({ kind }, [C, bind('start', 'c', .5, .5), bind('end', 'b', .2, .25, loose)]))[1], [500, 280], '两头不在一个对象上')
  for (const [a, b, arc, elbow] of [[loose, loose, [[440, 240], [560, 320]], [[500, 280], [500, 280]]], [{}, loose, [[440, 240], [560, 320]], [[440, 240], [500, 280]]], [loose, {}, [[440, 240], [560, 320]], [[500, 280], [560, 320]]]]) for (const [kind, expected] of [['arc', arc], ['elbow', elbow]]) assert.deepEqual(await draws({ kind }, [bind('start', 'b', .2, .25, a), bind('end', 'b', .8, .75, b)]), expected, kind)
})

test('指针快慢：以前的快慢每 16 毫秒减一半；刚动起来还不算快；时间没动也不出错', () => {
  const paced = (...steps) => { let time = 1e5, x = 0; const pace = createPace({ time, point: { x, y: 0 } }); for (const [way, after] of steps) { x += way; time += after; pace.add({ time, point: { x, y: 0 } }) } return Math.round(pace.speed * 1000) / 1000 }, steps = (n, ...step) => Array.from({ length: n }, () => step)
  for (const [expected, ...given] of [[0], [0, [0, 100]], [.5, [16, 16]], [.75, [16, 16], [16, 16]], [.75, [16, 16], [-16, 16]], [.25, [16, 16], [0, 16]], [.125, [16, 16], [0, 32]], [1, ...steps(40, 8, 8)], [.3, ...steps(40, 2.4, 8)], [.387, [0, 500], [12, 500], [12, 16]]]) assert.equal(paced(...given), expected, JSON.stringify(given))
  assert.ok(paced([40, 0]) > 1 && Number.isFinite(paced([40, 0])))
})
