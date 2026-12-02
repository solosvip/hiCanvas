import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { board, create, geo, group, name } from './words-fixture.mjs'

// Pressing elsewhere, Shift on the picture, Command on a handle and panning while a
// picture is cropped (#301). Every expectation was read from the isolated legacy editor
// with native input, 2026-12-02 (N31-N33), except where "on purpose" says otherwise.
const cropped = { topLeft: { x: .25, y: .25 }, bottomRight: { x: .75, y: .75 } }
const picture = (rotation = 0, x = 300) => create('a', 'image', x, 200, { w: 200, h: 160, crop: cropped }, rotation ? { rotation } : {})
const others = [geo('b', 560, 200, 100, 100), geo('c', 300, 420, 100, 80), geo('d', 430, 420, 100, 80), group('grp', 'c', 'd')]
const right = { button: 2, buttons: 2 }, finger = { pointerType: 'touch' }, meta = { metaKey: true }, shift = { shiftKey: true }, alt = { altKey: true }
const round = value => Math.round(value * 10000) / 10000

async function cropping(run, shape = picture()) {
  await board([shape, ...others], async found => {
    const { f, state } = found
    f.interaction.cropImage({ type: 'start', id: 'shape:a' })
    const crop = () => name(state().croppingId) || null, ids = () => state().selectedIds.map(name)
    const seen = () => { const a = f.session.store.get('shape:a'), c = a.props.crop; return [a.x, a.y, a.props.w, a.props.h, ...[c.topLeft.x, c.topLeft.y, c.bottomRight.x, c.bottomRight.y].map(round)] }
    const at = id => { const { x, y } = f.session.store.get(`shape:${id}`); return [x, y] }
    const drag = async (from, to, extra = {}, then) => {
      f.wait(); f.pointer('move', ...from, { buttons: 0, ...extra }); f.pointer('down', ...from, extra)
      const pressed = [state().mode, crop(), ids()]
      f.pointer('move', (from[0] + to[0]) / 2, (from[1] + to[1]) / 2, extra); f.pointer('move', ...to, extra)
      const dragged = [state().mode, crop(), ids()]
      await then?.()
      await f.pointer('up', ...to, { ...extra, buttons: 0 })
      return { pressed, dragged, released: [state().mode, crop(), ids()] }
    }
    await run({ ...found, crop, ids, seen, at, drag })
  })
}

test('裁剪中按在框外：先结束裁剪，这一下照普通按下处理；右键什么都不做', async () => {
  // Empty: deselects, a drag draws a box; Option scribbles, Shift keeps the selection.
  await cropping(async ({ drag }) => { const r = await drag([280, 180], [295, 190]); assert.deepEqual([r.pressed.slice(1), r.dragged, r.released.slice(1)], [[null, []], ['marquee', null, []], [null, []]]) })
  await cropping(async ({ drag }) => { const r = await drag([280, 180], [330, 230], alt); assert.deepEqual([r.dragged[0], r.dragged[1], r.released.slice(1)], ['scribble', null, [null, ['a']]]) })
  await cropping(async ({ drag }) => { const r = await drag([280, 180], [330, 230], shift); assert.deepEqual([r.pressed.slice(1), r.dragged, r.released.slice(1)], [[null, ['a']], ['marquee', null, ['a']], [null, ['a']]]) })
  // Another object is chosen and goes with the pointer; a member of a group chooses the group.
  await cropping(async ({ f, drag, at, seen }) => { const before = seen(), commits = f.commits.length, r = await drag([600, 240], [640, 260]); assert.deepEqual([r.pressed.slice(1), r.released.slice(1), at('b'), seen(), f.commits.length - commits], [[null, ['b']], [null, ['b']], [600, 220], before, 1]) })
  await cropping(async ({ drag, at }) => { const r = await drag([340, 450], [370, 470]); assert.deepEqual([r.pressed.slice(1), r.released.slice(1), at('grp')], [[null, ['grp']], [null, ['grp']], [330, 440]]) })
  await cropping(async ({ drag, at }) => { const r = await drag([600, 240], [640, 260], shift); assert.deepEqual([r.pressed.slice(1), r.released.slice(1), at('a'), at('b')], [[null, ['a', 'b']], [null, ['a', 'b']], [340, 200], [600, 200]]) })
  // A finger, the same.
  await cropping(async ({ f, crop, ids }) => { f.wait(); await f.click(250, 150, finger); assert.deepEqual([crop(), ids()], [null, []]) })
  await cropping(async ({ drag }) => { const r = await drag([250, 150], [330, 190], finger); assert.deepEqual([r.dragged, r.released.slice(1)], [['marquee', null, []], [null, []]]) })
  await cropping(async ({ drag, at }) => { const r = await drag([600, 240], [640, 260], finger); assert.deepEqual([r.pressed.slice(1), r.released.slice(1), at('b')], [[null, ['b']], [null, ['b']], [600, 220]]) })
  // A right press, outside, on another object or inside, leaves the crop as it is.
  for (const point of [[280, 180], [600, 240], [400, 280]]) await cropping(async ({ drag, at, seen }) => {
    const before = seen(), r = await drag(point, [point[0] + 1, point[1] + 1], right)
    assert.deepEqual([r.pressed.slice(1), r.released.slice(1), at('b'), seen()], [['a', ['a']], ['a', ['a']], [560, 200], before], `右键 ${point}`)
  })
})

test('裁剪中按 Shift 拖图：只沿屏幕上移动多的那个方向走，一样多走横的；转过的图也按屏幕', async () => {
  for (const [to, crop] of [[[420, 292], [.2, .25, .7, .75]], [[412, 300], [.25, .1875, .75, .6875]], [[415, 295], [.2125, .25, .7125, .75]], [[420, 268], [.2, .25, .7, .75]]]) await cropping(async ({ f, drag, seen, crop: cropId }) => {
    const before = f.commits.length; await drag([400, 280], to, shift)
    assert.deepEqual([seen().slice(4), cropId(), f.commits.length - before], [crop, 'a', 1], `Shift 拖到 ${to}`)
  })
  // Turned half a radian: along the screen, not along the picture.
  await cropping(async ({ drag, seen }) => { await drag([500, 280], [520, 292], shift); assert.deepEqual(seen().slice(4), [.2061, .28, .7061, .78]) }, picture(.5, 400))
  await cropping(async ({ drag, seen }) => { await drag([500, 280], [520, 292]); assert.deepEqual(seen().slice(4), [.1917, .2471, .6917, .7471]) }, picture(.5, 400))
})

test('拖图途中按下、放开 Shift 马上变，之后的移动照新的算；Esc 撤掉还在裁剪', async () => {
  const held = async (f, steps) => {
    f.wait(); f.pointer('move', 400, 280, { buttons: 0 }); f.pointer('down', 400, 280); f.pointer('move', 410, 286); f.pointer('move', 420, 292)
    const seen = []; for (const step of steps) seen.push(step())
    return seen
  }
  await cropping(async ({ f, seen }) => {
    const readings = await held(f, [
      () => seen().slice(4, 6),
      () => { f.key('Shift', shift); return seen().slice(4, 6) },
      () => { f.pointer('move', 421, 292, shift); return seen().slice(4, 6) },
      // On purpose: the legacy editor lets Shift go some tens of milliseconds late, as an ordinary drag does.
      () => { f.key('Shift', {}, 'key_up'); return seen().slice(4, 6) },
      () => { f.pointer('move', 422, 292); return seen().slice(4, 6) },
    ])
    assert.deepEqual(readings, [[.2, .2125], [.2, .25], [.1975, .25], [.1975, .2125], [.195, .2125]])
    await f.pointer('up', 422, 292)
  })
  // On purpose, not read from the legacy editor: on a corner too Shift counts at once, as in every other drag here.
  await cropping(async ({ f, seen }) => {
    f.wait(); f.pointer('move', 300, 200, { buttons: 0 }); f.pointer('down', 300, 200); f.pointer('move', 310, 206); f.pointer('move', 340, 212)
    const readings = [seen().slice(0, 4)]; f.key('Shift', shift); readings.push(seen().slice(0, 4)); f.key('Shift', {}, 'key_up'); readings.push(seen().slice(0, 4))
    assert.deepEqual(readings, [[340, 212, 160, 148], [340, 232, 160, 128], [340, 212, 160, 148]]); await f.pointer('up', 340, 212)
  })
  await cropping(async ({ f, seen, crop, ids }) => {
    const before = seen(), commits = f.commits.length
    f.wait(); f.pointer('down', 400, 280); f.pointer('move', 420, 292, shift); f.key('Escape')
    assert.deepEqual([seen(), crop(), ids()], [before, 'a', ['a']]); await f.pointer('up', 420, 292); assert.deepEqual([seen(), f.commits.length], [before, commits])
  })
})

test('裁剪中按住 Command 拖角或边：裁这一次，松手结束裁剪、图还选着；中途松开 Command 也一样；Esc 撤掉并结束裁剪', async () => {
  const commanded = async (f, from, { up = meta, escape = false } = {}) => {
    f.wait(); f.pointer('move', ...from, { buttons: 0, ...meta }); f.pointer('down', ...from, meta)
    f.pointer('move', from[0] + 10, from[1] + 6, meta); f.pointer('move', from[0] + 20, from[1] + 12, meta)
    if (escape) f.key('Escape')
    if (up !== meta) f.pointer('move', from[0] + 21, from[1] + 12, up)
    await f.pointer('up', from[0] + 21, from[1] + 12, { ...up, buttons: 0 })
  }
  await cropping(async ({ f, seen, crop, ids }) => { const commits = f.commits.length; await commanded(f, [300, 200]); assert.deepEqual([seen(), crop(), ids(), f.commits.length - commits], [[321, 212, 179, 148, .3025, .2875, .75, .75], null, ['a'], 1]) })
  await cropping(async ({ f, seen, crop, ids }) => { await commanded(f, [400, 200]); assert.deepEqual([seen(), crop(), ids()], [[300, 212, 200, 148, .25, .2875, .75, .75], null, ['a']]) })
  await cropping(async ({ f, seen, crop, ids }) => { await commanded(f, [300, 200], { up: {} }); assert.deepEqual([seen(), crop(), ids()], [[321, 212, 179, 148, .3025, .2875, .75, .75], null, ['a']]) })
  await cropping(async ({ f, seen, crop, ids }) => { const before = seen(), commits = f.commits.length; await commanded(f, [300, 200], { escape: true }); assert.deepEqual([seen(), crop(), ids(), f.commits.length], [before, null, ['a'], commits]) })
})

test('裁剪中拖画板、改视角以后还在裁剪：Esc 退出裁剪、图还选着，再按一次才取消选择', async () => {
  const escapes = ({ f, state, crop, ids }) => { const seen = [[state().mode, crop(), ids()]]; f.key('Escape'); seen.push([state().mode, crop(), ids()]); f.key('Escape'); seen.push([state().mode, crop(), ids()]); return seen }
  const after = [['cropping', 'a', ['a']], ['idle', null, ['a']], ['idle', null, []]]
  // Space held, from the empty board, the picture or a corner: the board moves, the picture does not.
  for (const from of [[250, 560], [400, 280], [300, 200]]) await cropping(async found => {
    const { f, state, seen } = found, before = seen(), camera = state().camera
    f.key(' ', { code: 'Space' }); f.wait(); f.pointer('down', ...from); f.pointer('move', from[0] + 25, from[1] + 15); f.pointer('move', from[0] + 50, from[1] + 30)
    assert.equal(found.crop(), 'a'); await f.pointer('up', from[0] + 50, from[1] + 30); f.key(' ', { code: 'Space' }, 'key_up')
    assert.deepEqual([seen(), state().camera.x - camera.x, state().camera.y - camera.y], [before, 50, 30], `空格 ${from}`)
    assert.deepEqual(escapes(found), after, `空格 ${from}`)
  })
  // The middle button, and a camera set from outside.
  await cropping(async found => { const { f } = found; f.wait(); f.pointer('down', 250, 560, { button: 1, buttons: 4 }); f.pointer('move', 300, 590, { buttons: 4 }); await f.pointer('up', 300, 590, { button: 1, buttons: 0 }); assert.deepEqual(escapes(found), after) })
  await cropping(async found => { found.f.interaction.setCamera({ x: 20, y: 10, z: 1.25 }); assert.deepEqual(escapes(found), after) })
})
