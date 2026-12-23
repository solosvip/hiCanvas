import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvasSnapshot } from '../model/index.js'
import { createCanvasInteraction, createEditorSession, executeCanvasCommands } from '../engine/index.js'
import { describeSelection, fitCrop, fitSelection, fittedHandles, hitSelectionHandle } from '../engine/interaction/selection-handles.js'

// A handle's cursor as its kind and its angle on the screen in whole degrees.
const look = state => ['resize', 'rotate'].includes(state.handleCursor) ? `${state.handleCursor} ${Math.round(state.cursorRotation * 180 / Math.PI) % 360}` : state.handleCursor

// What the frame of a cropped picture is made of and what it can be held by. Positions
// are those of the isolated legacy editor with native input (2026-12-01, N01-N07).
const whole = { topLeft: { x: .25, y: .25 }, bottomRight: { x: .75, y: .75 } }
const picture = (w = 200, h = 160, rest = {}) => ({ type: 'create_shape', id: 'shape:a', shapeType: 'image', x: 300, y: 200, ...rest, props: { w, h, assetId: null, crop: whole, ...rest.props } })
async function board(commands, run, { camera } = {}) {
  let { snapshot } = executeCanvasCommands(createCanvasSnapshot(), commands), revision = 0, time = 0, gate = null
  const commits = []
  const session = await createEditorSession({ actor: 'frame', transport: { read: async () => ({ snapshot, revision: String(revision) }), subscribe: () => () => {},
    commit: async request => { await gate; commits.push(request); const result = executeCanvasCommands(snapshot, request.commands); snapshot = result.snapshot; return { ...result, revision: String(++revision) } } } })
  const interaction = createCanvasInteraction({ session, edgeScrolling: false, ...(camera && { camera }) })
  const state = () => interaction.state.get(), shape = (id = 'shape:a') => session.store.get(id)
  const pointer = (type, x, y, extra = {}) => interaction.dispatch({ type: `pointer_${type}`, time: time += 20, pointerId: 1, button: 0, buttons: type === 'up' || type === 'move' && !extra.held ? 0 : 1, point: { x, y }, ...extra })
  const b = { session, interaction, state, shape, commits, pointer, pause: () => { time += 1000 },
    key: (key, extra = {}) => interaction.dispatch({ type: 'key_down', time: time += 20, key, ...extra }),
    hold: () => { let resume; gate = new Promise(resolve => { resume = resolve }); return () => { gate = null; resume() } },
    remote: async changes => { snapshot = executeCanvasCommands(snapshot, [{ type: 'update', id: 'shape:a', changes }]).snapshot; revision++; await session.refresh() },
    crop: () => interaction.cropImage({ type: 'start', id: 'shape:a' }), frame: () => state().overlays.find(item => item.kind === 'crop'),
    // Corners, sides, the finger's rotate handle: what of it there is to see.
    seen: () => (b.frame()?.handles || []).filter(handle => !handle.hidden && (handle.kind === 'resize' || handle.touch)).map(handle => handle.id),
    press: (x, y, extra) => { b.pause(); pointer('move', x, y, extra); pointer('down', x, y, extra) }, drag: (x, y, extra = {}) => pointer('move', x, y, { held: true, ...extra }), release: (x, y, extra) => pointer('up', x, y, extra),
    over: (x, y, extra) => { pointer('move', x, y, extra); return look(state()) } }
  try { b.crop(); await run(b) } finally { interaction.dispose(); session.dispose() }
}
const corners = ['top_left', 'top_right', 'bottom_right', 'bottom_left'], sides = ['top', 'right', 'bottom', 'left'], sorted = list => [...list].sort()
const finger = { pointerType: 'touch' }, meta = { metaKey: true }
const round = value => Math.round(value * 1e6) / 1e6

test('裁剪框：两边都到 40 像素有四个角和四条边，一边不到就只剩左上和右下；按屏幕算', async () => {
  for (const [w, h, few] of [[200, 160], [40, 40], [39.9, 39.9, true], [200, 39.9, true], [39.9, 160, true], [2, 2, true], [1, 1, true]]) for (const z of [.5, 1, 4])
    await board([picture(w / z, h / z)], b => { assert.deepEqual(sorted(b.seen()), sorted(few ? ['top_left', 'bottom_right'] : [...corners, ...sides]), `${w}×${h} ${z}`); assert.equal(b.frame().edges, undefined); assert.deepEqual(b.frame().image.src, '') }, { camera: { x: 0, y: 0, z } })
  await board([picture(200, 160, { rotation: .3, props: { flipX: true, flipY: true } })], b => { assert.equal(b.seen().length, 8); assert.equal(b.frame().rotation, .3); assert.deepEqual(Object.values(b.frame().bounds).map(round), [300, 200, 200, 160]) })
  await board([picture(40, 40, { rotation: .3 })], b => assert.equal(b.seen().length, 8, '转过的不因为小数误差少画'))
  const overlay = { bounds: { w: 39, h: 200 }, rotation: 0, handles: [] }
  assert.deepEqual(fitCrop(overlay, 1, false), { corners: 2, rotate: null, edges: 'hidden' }); assert.deepEqual(fitCrop(overlay, 2, false), { corners: 4, rotate: null, edges: 'drawn' })
})

test('手指裁剪：和选中的图片一样有旋转柄，下面；倒过来在上面；窄的在左边；又窄又矮没有', async () => {
  for (const [w, h, rotation, at] of [[200, 160, 0, [100, 160, 0, 1]], [32, 160, 0, [16, 160, 0, 1]], [31.9, 160, 0, [0, 80, -1, 0]], [31.9, 32, 0, [0, 16, -1, 0]], [31.9, 31.9, 0, null], [200, 10, 0, [100, 10, 0, 1]], [200, 160, Math.PI, [100, 0, 0, -1]], [200, 160, 2.5, [100, 160, 0, 1]], [200, 160, 2.54, [100, 0, 0, -1]], [200, 160, 3.8, [100, 160, 0, 1]]])
    await board([picture(w, h, { rotation })], b => {
      assert.ok(!b.seen().includes('touch'), '鼠标没有'); b.pointer('move', 50, 50, finger); b.interaction.dispatch({ type: 'pointer_down', time: 1e6, pointerId: 9, button: 0, buttons: 1, point: { x: 300, y: 200 }, ...finger })
      const touch = b.frame().handles.find(handle => handle.touch)
      assert.deepEqual(touch ? [touch.x, touch.y, touch.directionX, touch.directionY].map(round) : null, at, `${w}×${h} ${rotation}`)
    }, { camera: { x: 0, y: 0, z: 1 } })
  const handles = [{ id: 'top', kind: 'resize', corner: false, x: 10, y: 0 }, { id: 'top_left', kind: 'rotate', x: 0, y: 0 }], rotate = z => fitCrop({ bounds: { w: 20, h: 20 }, rotation: 0, handles }, z, true).rotate
  assert.deepEqual([1, 1.59, 1.6, 4].map(rotate), [null, null, 'bottom', 'bottom'], '按屏幕算'); assert.deepEqual(fittedHandles({ bounds: { w: 20, h: 20 }, handles }, { corners: 4, edges: 'drawn' }).map(handle => Boolean(handle.edge)), [true, false], '旋转区不是边')
})

test('鼠标：角 ±6、边 ±4、角外的圆转动，和选中时一样；里面、外面都是普通箭头，拖图时是移动', async () => {
  await board([picture()], async b => {
    for (const [x, y, cursor] of [[294, 194, 'resize 45'], [306, 206, 'resize 45'], [307, 206, null], [506, 194, 'resize 135'], [400, 196, 'resize 90'], [400, 204, 'resize 90'], [400, 205, null], [400, 195, null], [296, 280, 'resize 0'], [295, 280, null], [504, 280, 'resize 0'], [290, 190, 'rotate 0'], [510, 370, 'rotate 180'], [400, 280, null], [700, 600, null]]) assert.equal(b.over(x, y), cursor, `${x},${y}`)
    b.press(400, 280); assert.equal(b.state().handleCursor, null); b.drag(410, 285); assert.equal(b.state().handleCursor, 'move'); await b.release(410, 285); assert.equal(b.state().handleCursor, null)
    b.press(400, 280); b.drag(410, 285); b.key('Escape'); assert.equal(b.state().handleCursor, null, '取消'); await b.release(410, 285)
    b.press(400, 200); b.drag(400, 190); assert.equal(look(b.state()), 'resize 90'); await b.release(400, 190)
  })
  await board([picture(200, 160, { rotation: Math.PI / 2 })], b => { assert.equal(b.over(300, 300), 'resize 0'); assert.equal(b.over(300, 200), 'resize 135'); assert.equal(b.over(310, 190), 'rotate 90') })
  // Smaller than what is drawn for it: still taken where it was.
  await board([picture(30, 30)], b => { assert.equal(b.over(330, 200), 'resize 135'); assert.equal(b.over(315, 200), 'resize 90') })
})

test('手指：角外 22 像素、边从头到尾外 22 像素都算，里面到边长的四分之一、最多 22；角在边前面', async () => {
  const hit = async (x, y, [w, h] = [200, 160], z = 1) => { let found; await board([picture(w / z, h / z, { x: 300 / z, y: 200 / z })], b => { b.press(x, y, finger); b.drag(x + 8, y + 7, finger); const { mode, croppingId } = b.state(), { props, rotation, x: left, y: top } = b.shape(); found = !croppingId ? 'out' : mode === 'rotating' || rotation ? 'turn' : mode === 'crop-moving' ? 'move' : [round(left * z) !== 300 && 'left', round(top * z) !== 200 && 'top', round((left + props.w) * z) !== 300 + w && 'right', round((top + props.h) * z) !== 200 + h && 'bottom'].filter(Boolean).join(' ') }, { camera: { x: 0, y: 0, z } }); return found }
  for (const [x, y, part] of [[278, 178, 'left top'], [277, 200, 'out'], [322, 222, 'left top'], [323, 200, 'top'], [300, 223, 'left'], [477, 200, 'top'], [522, 382, 'right bottom'], [522, 178, 'top right'], [278, 382, 'left bottom'],
    [400, 178, 'top'], [400, 177, 'out'], [400, 222, 'top'], [400, 223, 'move'], [278, 280, 'left'], [277, 280, 'out'], [322, 280, 'left'], [323, 280, 'move'], [522, 300, 'right'], [523, 300, 'out'], [478, 300, 'right'], [477, 300, 'move'], [450, 382, 'bottom'], [450, 383, 'out'], [450, 338, 'bottom'], [450, 337, 'move']])
    for (const z of [.5, 1, 2]) assert.equal(await hit(x, y, undefined, z), part, `${x},${y} ${z}`)
  // Under the middle of the bottom is the rotate handle, 15.75 px off: whichever is nearer.
  for (const [x, y, part] of [[400, 360], [400, 367], [400, 375.75, 'turn'], [400, 368, 'turn'], [378, 375, 'turn'], [377, 375, 'bottom'], [378, 368, 'turn'], [380, 367, 'bottom'], [400, 397, 'turn'], [400, 398, 'out']]) assert.equal(await hit(x, y), part || 'bottom', `${x},${y}`)
  // A quarter across, and 6 px at least: the middle of a small one still moves the picture.
  for (const [x, y, part] of [[315, 208, 'top'], [320, 209, 'top'], [320, 211, 'move'], [320, 220, 'move'], [309, 220, 'left'], [311, 220, 'move'], [320, 180, 'top'], [320, 177, 'out']]) assert.equal(await hit(x, y, [40, 40]), part, `小 ${x},${y}`)
  assert.equal(await hit(306, 208, [16, 160]), 'left top'); assert.equal(await hit(308, 280, [16, 160]), 'move'); assert.equal(await hit(305, 280, [16, 160]), 'left')
  assert.equal(await hit(305, 215), 'left top', '角先于边');
  assert.equal(await hit(304, 280, [10, 160]), 'left'); assert.equal(await hit(306, 280, [10, 160]), 'right'); assert.equal(await hit(285, 250, [10, 160]), 'left'); assert.equal(await hit(325, 250, [10, 160]), 'right')
  // The ends of a side that is not drawn can be taken all the same; past them nothing is.
  assert.equal(await hit(440, 200, [200, 30]), 'top'); assert.equal(await hit(600, 200), 'out')
  // Only while cropping: a selected object has no sides for a finger.
  const selected = { bounds: { x: 0, y: 0, w: 200, h: 160 }, rotation: 0, handles: [{ id: 'top', kind: 'resize', x: 100, y: 0, corner: false }] }
  assert.equal(hitSelectionHandle(selected, { x: 60, y: 0 }, 1, undefined, true), null); assert.equal(hitSelectionHandle({ ...selected, handles: fittedHandles(selected, { corners: 4, edges: 'drawn' }) }, { x: 60, y: 0 }, 1, undefined, true).id, 'top')
})

test('按住手柄或图里还看得见裁剪框；拖起来就收，原图还在，松手、取消再画', async () => {
  for (const [from, to, mode] of [[[300, 200], [320, 212], 'crop-resizing'], [[400, 200], [400, 212], 'crop-resizing'], [[400, 280], [420, 290], 'crop-moving']]) for (const end of ['release', 'escape']) await board([picture()], async b => {
    const bare = () => [b.frame().edges, b.frame().handles.length, Boolean(b.frame().image)]
    b.press(...from); assert.deepEqual([b.state().mode, b.seen().length, b.frame().edges], ['cropping', 8, undefined], '按住')
    b.drag(from[0] + 3, from[1] + 2); assert.equal(b.seen().length, 8, '没动够'); b.drag(...to); assert.equal(b.state().mode, mode); assert.deepEqual(bare(), [false, 0, true])
    if (end === 'release') await b.release(...to); else { b.key('Escape'); await b.release(...to) }
    assert.deepEqual([b.state().mode, b.seen().length, b.frame().edges, b.commits.length], ['cropping', 8, undefined, end === 'release' ? 1 : 0])
  })
  await board([picture()], async b => { b.interaction.cropImage({ type: 'zoom_begin' }); b.interaction.cropImage({ type: 'zoom', value: 20 }); assert.deepEqual([b.state().mode, b.seen().length, b.state().handleCursor], ['crop-zooming', 8, null], '滑块缩放时还在'); await b.interaction.cropImage({ type: 'zoom_end' }) })
  await board([picture()], async b => { b.interaction.cropImage({ type: 'finish' }); b.press(500, 280, meta); assert.equal(b.seen().length, 8, 'Command 按住'); b.drag(470, 280, meta); assert.deepEqual([b.state().mode, b.frame().handles], ['crop-resizing', []]); await b.release(470, 280, meta); assert.deepEqual([b.frame(), b.state().mode, look(b.state())], [undefined, 'idle', 'resize 0']) })
})

test('裁剪中转图片：角外按住就收起裁剪框，绕中心转，裁剪的范围不变，一次提交，松手还在裁剪', async () => {
  for (const [x, y] of [[290, 190], [510, 190], [510, 370], [290, 370]]) await board([picture()], async b => {
    b.press(x, y); assert.deepEqual([b.state().mode, b.state().croppingId, b.state().overlays.length], ['pointing', 'shape:a', 0], '按住，框外的原图也没有')
    const angle = Math.PI / 2, to = [400 - (y - 280), 280 + (x - 400)]; b.drag((x + to[0]) / 2, (y + to[1]) / 2 + 30); assert.equal(b.state().mode, 'rotating'); b.drag(...to)
    const { rotation, x: left, y: top, props } = b.shape(); assert.deepEqual([round(rotation), round(left), round(top), props.w, props.h, props.crop], [round(angle), 480, 180, 200, 160, whole])
    assert.deepEqual([b.state().croppingId, b.state().overlays.length, b.commits.length], ['shape:a', 0, 0]); await b.release(...to)
    assert.deepEqual([b.state().mode, b.state().croppingId, b.seen().length, b.commits.length, round(b.frame().rotation)], ['cropping', 'shape:a', 8, 1, round(angle)])
    b.press(480, 180); b.drag(460, 190); assert.equal(b.state().mode, 'crop-resizing', '转过以后接着裁'); await b.release(460, 190); assert.equal(b.commits.length, 2)
  })
  await board([picture()], async b => {
    b.press(290, 190); await b.release(290, 190, { clickCount: 1 }); b.pointer('down', 290, 190, { clickCount: 2 }); assert.equal(b.frame(), undefined); await b.release(290, 190, { clickCount: 2 })
    const { x, y, rotation, props } = b.shape(); assert.deepEqual([x, y, rotation, props.w, props.h, props.crop.topLeft, props.crop.bottomRight], [200, 120, 0, 400, 320, { x: 0, y: 0 }, { x: 1, y: 1 }], '双击旋转区恢复整张'); assert.deepEqual([b.state().mode, b.state().croppingId, b.commits.length, b.seen().length], ['cropping', 'shape:a', 1, 8])
  })
  await board([picture()], async b => { b.press(290, 190); b.drag(330, 150, { shiftKey: true }); assert.equal(round(b.shape().rotation % (Math.PI / 12)), 0, 'Shift 按 15 度'); b.key('Escape'); assert.deepEqual([b.shape().rotation, b.state().mode, b.state().croppingId, b.seen().length, b.commits.length], [0, 'cropping', 'shape:a', 8, 0], '取消'); await b.release(330, 150); assert.equal(b.state().croppingId, 'shape:a') })
  await board([picture()], async b => { b.press(290, 190); await b.release(290, 190); assert.deepEqual([b.state().mode, b.state().croppingId, b.commits.length, b.seen().length], ['cropping', 'shape:a', 0, 8], '没动'); b.key('Enter'); assert.equal(b.state().croppingId, null) })
  await board([picture()], async b => { b.press(400, 375.75, finger); assert.deepEqual([b.state().mode, b.seen()], ['pointing', []], '手指'); b.drag(440, 370, finger); assert.equal(b.state().mode, 'rotating'); await b.release(440, 370, finger); assert.notEqual(b.shape().rotation, 0); assert.deepEqual([b.state().mode, b.commits.length, b.seen().length], ['cropping', 1, 9]) })
})

test('裁剪中转到一半：别的手柄、按键、工具、远端锁定和改动都不留下转了一半的图', async () => {
  const turning = run => board([picture()], async b => { b.press(290, 190); b.drag(330, 150); assert.notEqual(b.shape().rotation, 0); await run(b) })
  await turning(async b => { b.pointer('down', 400, 280, { pointerId: 7 }); b.pointer('up', 400, 280, { pointerId: 7 }); assert.deepEqual([b.state().mode, b.commits.length], ['rotating', 0], '别的指针'); b.key('Enter'); assert.deepEqual([b.state().mode, b.state().croppingId], ['rotating', 'shape:a'], 'Enter'); await b.release(330, 150); assert.equal(b.commits.length, 1) })
  await turning(async b => { b.pointer('cancel', 330, 150); assert.deepEqual([b.shape().rotation, b.state().mode, b.state().croppingId, b.session.state.get().isGestureActive], [0, 'cropping', 'shape:a', false], '系统取消') })
  await turning(async b => { assert.throws(() => b.interaction.cropImage({ type: 'zoom_begin' }), /裁剪/); assert.equal(b.shape().rotation, 0); assert.equal(b.state().croppingId, 'shape:a') })
  await turning(async b => { b.interaction.cropImage({ type: 'cancel' }); assert.deepEqual([b.shape().rotation, b.state().croppingId, b.state().mode], [0, 'shape:a', 'cropping'], '取消当前操作'); b.interaction.cropImage({ type: 'cancel' }); assert.equal(b.state().croppingId, null) })
  await turning(async b => { b.interaction.cropImage({ type: 'finish' }); assert.deepEqual([b.shape().rotation, b.state().croppingId, b.state().mode, b.session.state.get().isGestureActive], [0, null, 'idle', false], '完成') })
  await turning(async b => { b.interaction.setTool('hand'); assert.deepEqual([b.shape().rotation, b.state().croppingId, b.session.state.get().isGestureActive], [0, null, false], '换工具') })
  await turning(async b => { b.interaction.setCamera({ x: 0, y: 0, z: 2 }); assert.deepEqual([b.shape().rotation, b.state().croppingId, b.state().mode], [0, 'shape:a', 'cropping'], '换视角') })
  await turning(async b => { await b.remote({ isLocked: true }); assert.equal(b.state().croppingId, null); b.drag(340, 140); await b.release(340, 140); assert.deepEqual([b.shape().rotation, b.commits.length, b.state().mode, b.session.state.get().isGestureActive], [0, 0, 'idle', false], '锁定'); await b.remote({ isLocked: false }); b.crop(); b.press(300, 200); b.drag(320, 212); await b.release(320, 212); assert.equal(b.commits.length, 1) })
  await turning(async b => { await b.remote({ x: 500 }); assert.throws(() => b.drag(340, 140), error => error.code === 'conflict'); assert.deepEqual([b.shape().x, b.shape().rotation, b.commits.length], [500, 0, 0], '远端移走') })
  await board([picture()], async b => { b.press(500, 280); b.drag(470, 280); await b.remote({ isLocked: true }); b.drag(460, 280); assert.deepEqual([b.session.state.get().isGestureActive, b.state().mode, b.commits.length], [false, 'idle', 0], '裁到一半被锁定') })
  await board([picture()], async b => {
    b.press(400, 280)
    b.drag(410, 290)
    const resume = b.hold(), saving = b.release(410, 290)
    b.press(290, 190)
    b.drag(330, 150)
    assert.notEqual(b.shape().rotation, 0, '保存中接着转')
    const next = b.release(330, 150)
    resume()
    await saving
    await next
    assert.deepEqual([b.commits.length, b.state().mode], [2, 'cropping'])
  })
})

test('按住 Command：角外的旋转区当成没在裁剪，框选；角和边照样裁剪；和选中时 Command 按旋转区一样', async () => {
  await board([picture()], async b => { b.press(290, 190, meta); assert.deepEqual([b.state().croppingId, b.state().mode], [null, 'marquee']); b.drag(310, 210, meta); await b.release(310, 210, meta); assert.deepEqual([b.shape().rotation, b.commits.length, b.state().mode], [0, 0, 'idle']) })
  await board([picture()], async b => { b.press(294, 194, meta); assert.equal(b.state().croppingId, 'shape:a'); b.drag(314, 206, meta); assert.equal(b.state().mode, 'crop-resizing'); await b.release(314, 206, meta); assert.equal(b.commits.length, 1) })
})

test('选中时不受影响：没有边条，手指碰不到边，小的规矩照旧', () => {
  const selection = { get: () => ({ x: 0, y: 0, w: 39, h: 200, rotation: 0 }), capability: () => ({ canScale: true }), canRotate: () => true }, overlay = describeSelection(selection, ['shape:a']), fit = fitSelection(overlay, 1, false)
  assert.deepEqual(fit, { corners: 4, rotate: null, bars: false }); assert.ok(fittedHandles(overlay, fit).every(handle => !handle.edge && !handle.hidden))
})
