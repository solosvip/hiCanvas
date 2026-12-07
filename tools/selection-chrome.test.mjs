import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvasSnapshot } from '../model/index.js'
import { readFile } from 'node:fs/promises'
import { createEditorSession, createCanvasInteraction, executeCanvasCommands } from '../engine/index.js'
import { canvasFontFaces } from '../renderer/fonts/manifest.js'
import { prepareTextLayout } from '../renderer/geometry.js'
import { createSelectionChrome, selectionChrome } from '../engine/interaction/selection-chrome.js'
import { attachCanvasInput } from '../src/new-editor/input.js'

await prepareTextLayout(await Promise.all(canvasFontFaces.map(async face => ({ ...face, bytes: new Uint8Array(await readFile(face.url)) }))))
const word = text => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })
const geo = (id, x, y, more = {}) => ({ type: 'create_shape', id: `shape:${id}`, shapeType: 'geo', x, y, props: { w: 100, h: 80, fill: 'solid', dash: 'solid', ...more.props }, ...more.rest })
const arrow = (id, y) => ({ type: 'create_shape', id: `shape:${id}`, shapeType: 'arrow', x: 0, y, props: { start: { x: 0, y: 0 }, end: { x: 200, y: 0 }, dash: 'solid' } })
const line = (id, y) => ({ type: 'create_shape', id: `shape:${id}`, shapeType: 'line', x: 0, y, props: { dash: 'solid', points: { a1: { id: 'a1', index: 'a1', x: 0, y: 0 }, a2: { id: 'a2', index: 'a2', x: 200, y: 0 } } } })
async function setup(commands = [], options = {}) {
  let current = executeCanvasCommands(createCanvasSnapshot(), [geo('a', 0, 0), geo('b', 200, 0), ...commands]).snapshot, revision = 0
  const session = await createEditorSession({ actor: 'chrome', transport: {
    read: async () => ({ snapshot: current, revision: String(revision) }), subscribe: () => () => {},
    commit: async request => { const result = executeCanvasCommands(current, request.commands); current = result.snapshot; return { ...result, revision: String(++revision) } },
  } })
  const interaction = createCanvasInteraction({ session, toolIds: ['select', 'hand', 'draw'], ...options })
  let time = 0
  const send = input => interaction.dispatch({ ...input, time: ++time }), state = () => interaction.state.get()
  const pointer = (type, x, y, extra = {}) => send({ type: `pointer_${type}`, point: { x, y }, pointerId: 1, pointerType: 'mouse', button: 0, buttons: ['up', 'move'].includes(type) && !extra.buttons ? 0 : 1, pressure: .5, ...extra })
  const of = kind => state().overlays.find(item => item.kind === kind)
  return { session, interaction, pointer, send, state, of, click: async (x, y, extra) => { pointer('down', x, y, extra); await pointer('up', x, y, extra) },
    drag: (x, y, extra) => pointer('move', x, y, { buttons: 1, ...extra }), wheel: (dx, dy) => send({ type: 'wheel', point: { x: 50, y: 40 }, delta: { x: dx, y: dy } }), key: (type, key, extra) => send({ type: `key_${type}`, key, code: key === ' ' ? 'Space' : '', ...extra }),
    remote: async commands => { current = executeCanvasCommands(current, commands).snapshot; revision++; await session.refresh() }, close() { interaction.dispose(); session.dispose() } }
}
const outline = (ids, hoveredId = null, more) => ({ kind: 'outline', ids, labelIds: [], hoveredId, groups: [], ...more })

// The legacy readings of 2026-11-30, state by state.
test('每种状态画什么：轮廓、悬停、选择框、手柄', () => {
  const say = (state, pressed) => { const { outlines, hover, box, handles } = selectionChrome({ toolId: 'select', mode: 'idle', temporaryTool: null, ...state }, pressed); return [outlines && '轮廓', hover && '悬停', box && '框', handles && '手柄'].filter(Boolean).join(' ') }
  for (const mode of ['idle', 'pointing', 'panning', 'pinching', 'minimap-panning']) assert.equal(say({ mode }), '轮廓 悬停 框 手柄', mode)
  assert.equal(say({ temporaryTool: 'hand' }), '轮廓 悬停 框 手柄', '空格')
  assert.equal(say({}, true), '轮廓 框', '按住手柄')
  for (const mode of ['marquee', 'scribble']) assert.equal(say({ mode }), '轮廓 框', mode)
  for (const mode of ['dragging', 'resizing', 'rotating', 'connecting', 'cropping', 'drawing', 'anything else']) assert.equal(say({ mode }), '', mode)
  for (const toolId of ['hand', 'draw', 'eraser', 'laser', 'geo', 'arrow', 'text', 'note', 'frame']) assert.equal(say({ toolId }), '', toolId)
  assert.equal(say({ temporaryTool: 'zoom' }), '', '按住 Z'); assert.equal(say({ croppingId: 'shape:a' }), '', '裁剪')
  assert.equal(say({ textEditing: { id: 'shape:a', kind: 'geo' } }), '轮廓 悬停', '打字')
  assert.equal(say({ interactingVideoId: 'shape:a' }), '轮廓 悬停', '放视频'); assert.equal(say({ interactingEmbedId: 'shape:a' }), '轮廓 悬停', '用嵌入')
})

test('选择的角度变了框才换；不该有悬停的时候、正在打字的那个，都不描悬停', () => {
  const selection = { get: (ids, rotation) => ({ x: 0, y: 0, w: 20, h: 20, rotation: rotation || 0 }), capability: () => ({ canScale: true }), canRotate: () => true }
  const chromes = createSelectionChrome({ index: { getRecord: id => ({ id, type: 'geo' }) }, selection }), selectedIds = Object.freeze(['shape:a']), state = { selectedIds, hoveredId: 'shape:b', selectionRotation: null, camera: { x: 0, y: 0, z: 1 } }
  const on = { outlines: true, hover: true, box: false, handles: false }, seen = (more, chrome = on) => chromes.outline({ ...state, ...more }, chrome, 1)
  assert.equal(seen().hoveredId, 'shape:b'); assert.equal(seen({}, { ...on, hover: false }).hoveredId, null, '不该有悬停'); assert.equal(seen({ textEditing: { id: 'shape:b', kind: 'geo' } }).hoveredId, null, '正在打字的那个没被选中'); assert.equal(seen({}, { ...on, outlines: false }), null)
  const boxed = (more, handles = true, version = 1) => chromes.box({ ...state, ...more }, { ...on, box: true, handles }, version), first = boxed(); assert.equal(boxed(), first); assert.equal(boxed({ selectionRotation: .5 }).rotation, .5); assert.deepEqual(boxed({}, false).handles, []); assert.ok(boxed().handles.length); assert.notEqual(boxed({}, true, 2), first)
})

test('选中的描轮廓，悬停的另描一个；悬停已选中的、正在打字的不重复', async () => {
  const f = await setup()
  try {
    assert.deepEqual(f.state().overlays, [])
    f.pointer('move', 50, 40); assert.deepEqual(f.state().overlays, [outline([], 'shape:a')])
    await f.click(50, 40); assert.deepEqual(f.of('outline'), outline(['shape:a'])); assert.equal(f.state().hoveredId, 'shape:a')
    assert.deepEqual(f.state().overlays.map(o => o.kind), ['selection', 'outline']); assert.ok(!('edges' in f.of('selection')))
    f.pointer('move', 250, 40); assert.deepEqual(f.of('outline'), outline(['shape:a'], 'shape:b'))
    await f.click(250, 40, { shiftKey: true }); assert.deepEqual(f.of('outline'), outline(['shape:a', 'shape:b'])); assert.deepEqual(f.of('selection').bounds, { x: 0, y: 0, w: 300, h: 80 })
    assert.ok([f.of('outline'), f.of('outline').ids, f.of('outline').groups, f.of('outline').labelIds].every(Object.isFrozen))
    await f.click(500, 500); assert.deepEqual(f.state().overlays, [])
  } finally { f.close() }
})

test('一条箭头或线条没有框，多条才有；单个组的框是虚线，和别的一起时也有总框', async () => {
  const f = await setup([arrow('r', 300), line('l', 400), { type: 'group_shapes', ids: ['shape:a', 'shape:b'], groupId: 'shape:g' }])
  try {
    for (const [y, id] of [[300, 'shape:r'], [400, 'shape:l']]) { await f.click(100, y); assert.deepEqual(f.state().selectedIds, [id]); assert.equal(f.of('selection').edges, false); assert.ok(f.of('connection'), '控制点'); assert.deepEqual(f.of('outline'), outline([id])) }
    await f.click(100, 300, { shiftKey: true }); assert.deepEqual(f.state().selectedIds, ['shape:l', 'shape:r']); assert.ok(!('edges' in f.of('selection'))); assert.ok(!f.of('connection'))
    await f.click(500, 600); f.pointer('move', 50, 40); const frame = { x: 0, y: 0, w: 300, h: 80, rotation: 0 }
    assert.deepEqual(f.of('outline'), outline([], 'shape:g', { groups: [frame] }))
    await f.click(50, 40); assert.deepEqual(f.state().selectedIds, ['shape:g']); assert.deepEqual(f.of('outline'), outline(['shape:g'], 'shape:a', { groups: [frame] })); assert.equal(f.of('selection').edges, false); assert.ok(f.of('selection').handles.length)
    await f.click(100, 300, { shiftKey: true }); assert.ok(!('edges' in f.of('selection'))); assert.deepEqual(f.of('outline').groups, [frame]); f.pointer('move', 500, 600)
  } finally { f.close() }
})

test('转过的组，虚线框跟着转；组变了，框跟着变', async () => {
  const f = await setup([{ type: 'group_shapes', ids: ['shape:a', 'shape:b'], groupId: 'shape:g' }])
  try {
    await f.click(50, 40); const first = f.of('outline')
    await f.remote([{ type: 'put', record: { ...f.session.store.get('shape:g'), rotation: Math.PI / 2 } }])
    const [frame] = f.of('outline').groups; assert.ok(Math.abs(frame.rotation - Math.PI / 2) < 1e-9, String(frame.rotation)); assert.deepEqual([frame.w, frame.h].map(Math.round), [300, 80]); assert.notEqual(f.of('outline'), first)
  } finally { f.close() }
})

test('按住手柄留轮廓和框；移动、缩放、旋转中什么也不画，选择还在，松手回来', async () => {
  const f = await setup()
  try {
    await f.click(50, 40)
    f.pointer('down', 50, 40); assert.deepEqual(f.state().overlays.map(o => [o.kind, o.handles?.length > 0]), [['selection', true], ['outline', false]], '按住对象')
    f.drag(60, 50); f.drag(70, 60); assert.deepEqual(f.state().overlays, []); assert.deepEqual(f.state().selectedIds, ['shape:a']); await f.pointer('up', 70, 60)
    assert.deepEqual(f.of('selection').bounds, { x: 20, y: 20, w: 100, h: 80 }); assert.equal(f.state().hoveredId, 'shape:a')
    for (const [x, y, mode] of [[120, 100, 'resizing'], [128, 108, 'rotating']]) {
      f.pointer('move', x, y); f.pointer('down', x, y); assert.deepEqual(f.state().overlays.map(o => [o.kind, o.handles?.length ?? null]), [['selection', 0], ['outline', null]], `按住手柄 ${mode}`); assert.equal(f.of('outline').hoveredId, null)
      f.drag(x + 10, y + 30); f.drag(x - 10, y + 40); assert.deepEqual(f.state().overlays, [], mode); f.key('down', 'Escape'); f.key('up', 'Escape')
      assert.equal(f.of('selection').handles.length > 0, true, `${mode} 取消后`)
    }
    f.pointer('move', 400, 400); f.pointer('down', 400, 400); f.drag(390, 390); f.drag(10, 10); assert.deepEqual(f.state().overlays.map(o => [o.kind, o.handles?.length ?? null]), [['selection', 0], ['outline', null], ['marquee', null]], '框选')
    await f.pointer('up', 10, 10); assert.ok(f.of('selection').handles.length)
  } finally { f.close() }
})

test('打字时只描正在打字的那个：文字对象没有，箭头只有文字框；悬停别的照样描', async () => {
  const f = await setup([{ type: 'create_shape', id: 'shape:t', shapeType: 'text', x: 0, y: 200, props: { richText: word('Text'), size: 'xl' } }, { ...arrow('r', 400), props: { ...arrow('r', 400).props, richText: word('Lab') } }])
  try {
    for (const [x, y, id, expected] of [[50, 40, 'shape:a', outline(['shape:a'])], [20, 220, 'shape:t', undefined], [20, 400, 'shape:r', outline([], null, { labelIds: ['shape:r'] })]]) {
      await f.click(x, y); assert.deepEqual(f.state().selectedIds, [id]); await f.key('down', 'Enter', { code: 'Enter' }); await f.key('up', 'Enter', { code: 'Enter' }); assert.equal(f.state().textEditing?.id, id)
      assert.deepEqual(f.of('outline'), expected, id); assert.ok(!f.of('selection') && !f.of('connection'), id)
      f.pointer('move', 250, 40); assert.equal(f.state().hoveredId, 'shape:b'); assert.deepEqual(f.of('outline'), { ...(expected || outline([])), hoveredId: 'shape:b' }); f.pointer('move', x, y); assert.deepEqual(f.of('outline'), expected, `${id} 不另描自己`)
      await f.key('down', 'Escape', { code: 'Escape' }); await f.key('up', 'Escape', { code: 'Escape' }); assert.equal(f.state().textEditing, null); assert.ok(f.of('selection')); await f.click(600, 600)
    }
  } finally { f.close() }
})

test('换工具、按住 Z 不画，选择和悬停的对象都还在；回来就有', async () => {
  const f = await setup()
  try {
    await f.click(50, 40); f.pointer('move', 250, 40); const before = f.state().overlays
    for (const id of ['hand', 'draw']) { f.interaction.setTool(id); assert.deepEqual(f.state().overlays, [], id); assert.deepEqual(f.state().selectedIds, ['shape:a']); f.interaction.setTool('select'); assert.deepEqual(f.of('selection'), before[0]); assert.deepEqual(f.of('outline').ids, ['shape:a']) }
    f.pointer('move', 250, 40); f.key('down', 'z', { code: 'KeyZ' }); assert.equal(f.state().temporaryTool, 'zoom'); assert.deepEqual(f.state().overlays, [], '按住 Z'); f.key('up', 'z', { code: 'KeyZ' }); assert.deepEqual(f.of('outline'), outline(['shape:a'], 'shape:b'))
  } finally { f.close() }
})

test('悬停跟着画面走：滚动、跳转、对象移动、删除、撤销选择之后，都是指针下现在的那个', async () => {
  const f = await setup()
  try {
    f.pointer('move', 50, 40); assert.equal(f.state().hoveredId, 'shape:a')
    f.wheel(200, 0); assert.equal(f.state().hoveredId, 'shape:b', '滚动'); f.wheel(-200, 0); assert.equal(f.state().hoveredId, 'shape:a', '滚回')
    f.interaction.setCamera({ x: -200, y: 0, z: 1 }); assert.equal(f.state().hoveredId, 'shape:b', '跳转'); assert.equal(f.of('outline').hoveredId, 'shape:b')
    f.interaction.setCamera({ x: 400, y: 0, z: 1 }); assert.equal(f.state().hoveredId, null); assert.deepEqual(f.state().overlays, [])
    f.interaction.setCamera({ x: 0, y: 0, z: 1 }); assert.equal(f.state().hoveredId, 'shape:a')
    await f.remote([{ type: 'put', record: { ...f.session.store.get('shape:a'), x: 900 } }]); assert.equal(f.state().hoveredId, null, '对象被挪走')
    await f.remote([{ type: 'put', record: { ...f.session.store.get('shape:b'), x: 10 } }]); assert.equal(f.state().hoveredId, 'shape:b', '对象被挪来')
    await f.remote([{ type: 'delete', ids: ['shape:b'] }]); assert.equal(f.state().hoveredId, null, '对象被删')
  } finally { f.close() }
  const g = await setup()
  try {
    g.pointer('move', 1, 1); assert.equal(g.state().hoveredId, 'shape:a'); g.key('down', 'a', { metaKey: true, ctrlKey: true, code: 'KeyA' }); g.key('up', 'a'); assert.equal(g.state().hoveredId, null, '选择变了，指针下成了手柄'); g.pointer('move', 1, 2); assert.equal(g.state().hoveredId, null, '移到手柄上'); g.pointer('move', 50, 40); assert.equal(g.state().hoveredId, 'shape:a')
    await g.click(50, 40); await g.key('down', 'Enter', { code: 'Enter' }); await g.key('up', 'Enter', { code: 'Enter' }); assert.ok(g.state().textEditing); g.pointer('move', 250, 40); assert.equal(g.state().hoveredId, 'shape:b')
    g.interaction.setCamera({ x: 0, y: -300, z: 1 }); assert.equal(g.state().hoveredId, null, '打字时画面动了，悬停也跟着')
  } finally { g.close() }
  const k = await setup()
  try {
    k.wheel(0, 1); assert.equal(k.state().hoveredId, null, '滚轮不算指针'); k.wheel(0, -1); k.pointer('move', 50, 40, { target: 'minimap', canvasPoint: { x: 50, y: 40 } }); k.interaction.setCamera({ x: 1, y: 0, z: 1 }); assert.equal(k.state().hoveredId, null, '小地图上的指针不算')
    k.pointer('move', 50, 40); k.send({ type: 'pointer_cancel', pointerId: 1 }); k.interaction.setCamera({ x: 0, y: -1, z: 1 }); assert.equal(k.state().camera.y, -1); assert.equal(k.state().hoveredId, 'shape:a', '取消没有位置，按上一次的')
  } finally { k.close() }
})

test('手指不悬停，也不留下上一次的位置；手指之后鼠标照旧', async () => {
  const f = await setup()
  try {
    f.pointer('move', 50, 40); assert.equal(f.state().hoveredId, 'shape:a')
    f.pointer('down', 50, 40, { pointerType: 'touch', pointerId: 2 }); assert.equal(f.state().hoveredId, null); await f.pointer('up', 50, 40, { pointerType: 'touch', pointerId: 2 }); assert.equal(f.state().hoveredId, null)
    assert.deepEqual(f.state().selectedIds, ['shape:a']); f.interaction.setCamera({ x: -200, y: 0, z: 1 }); assert.equal(f.state().hoveredId, null, '手指抬起之后，视角动了也不悬停')
    f.pointer('move', 50, 40); assert.equal(f.state().hoveredId, 'shape:b')
    f.pointer('move', 51, 40, { pointerType: 'pen' }); assert.equal(f.state().hoveredId, 'shape:b', '笔可以悬停')
  } finally { f.close() }
})

test('指针离开画板就没有悬停，之后画面动了也没有；回来才有', async () => {
  const f = await setup()
  try {
    f.pointer('move', 50, 40); f.send({ type: 'pointer_leave' }); assert.equal(f.state().hoveredId, null); assert.deepEqual(f.state().overlays, [])
    f.interaction.setCamera({ x: -200, y: 0, z: 1 }); assert.equal(f.state().hoveredId, null); await f.remote([{ type: 'put', record: { ...f.session.store.get('shape:a'), x: 250 } }]); assert.equal(f.state().hoveredId, null)
    f.pointer('move', 50, 40); assert.equal(f.state().hoveredId, 'shape:b'); await f.click(50, 40); f.send({ type: 'pointer_leave' }); assert.deepEqual(f.state().selectedIds, ['shape:b'], '选择不受影响')
    assert.throws(() => f.interaction.dispatch({ type: 'pointer_leave', time: NaN }), { detail: /Input time/ })
  } finally { f.close() }
})

test('拖着画板走时悬停的不换；手势中不重新找', async () => {
  const f = await setup()
  try {
    f.pointer('move', 50, 40); f.key('down', ' ', { code: 'Space' }); f.pointer('down', 50, 40); assert.equal(f.state().hoveredId, 'shape:a'); f.drag(40, 40); f.drag(-150, 40)
    assert.equal(f.state().hoveredId, 'shape:a', '按着拖的还是它'); assert.equal(f.of('outline').hoveredId, 'shape:a'); await f.pointer('up', -150, 40); f.key('up', ' ', { code: 'Space' })
    f.interaction.setCamera({ x: 0, y: 0, z: 1 }); f.pointer('move', 50, 40); f.pointer('down', 50, 40); await f.remote([{ type: 'put', record: { ...f.session.store.get('shape:b'), x: 0 } }]); assert.equal(f.state().hoveredId, 'shape:a', '按住时有东西挪到指针下也不换'); await f.pointer('up', 50, 40); assert.equal(f.state().hoveredId, 'shape:b', '松手才换')
  } finally { f.close() }
})

test('几千个选中时：移动指针、移动画布不重新过滤编号、不重新描述选择，画面说的是同一份', async () => {
  const f = await setup(Array.from({ length: 300 }, (_, i) => geo(`n${i}`, 400 + i % 20 * 120, Math.floor(i / 20) * 100)))
  try {
    f.key('down', 'a', { metaKey: true, ctrlKey: true, code: 'KeyA' }); f.key('up', 'a'); const { selectedIds } = f.state(), box = f.of('selection'), lines = f.of('outline')
    assert.equal(selectedIds.length, 302); assert.equal(lines.ids, selectedIds, '同一份列表，不复制')
    f.pointer('move', 900, 900); f.pointer('move', 50, 40); f.interaction.setCamera({ x: 3, y: 4, z: 2 }); assert.equal(f.state().selectedIds, selectedIds); assert.equal(f.of('selection'), box); assert.equal(f.of('outline'), lines, '悬停已选中的不变')
    const { camera } = f.state(); f.interaction.setCamera({ x: 3, y: 4, z: 2 }); assert.equal(f.state().camera, camera, '没动的视角是同一份')
    f.wheel(0, 7); assert.notEqual(f.state().camera, camera); assert.equal(f.state().camera.x, 3); assert.ok(Object.isFrozen(f.state().camera))
  } finally { f.close() }
})

test('选中的对象被删、被锁：编号跟着少；别的对象变了，编号还是同一份', async () => {
  const f = await setup([geo('c', 400, 0)])
  try {
    await f.click(50, 40); await f.click(250, 40, { shiftKey: true }); const { selectedIds } = f.state()
    await f.remote([{ type: 'put', record: { ...f.session.store.get('shape:c'), x: 420 } }]); assert.equal(f.state().selectedIds, selectedIds)
    await f.remote([{ type: 'put', record: { ...f.session.store.get('shape:b'), isLocked: true } }]); assert.deepEqual(f.state().selectedIds, ['shape:a']); assert.deepEqual(f.of('outline').ids, ['shape:a'])
    await f.remote([{ type: 'delete', ids: ['shape:a'] }]); assert.deepEqual(f.state().selectedIds, []); assert.deepEqual(f.state().overlays, [])
  } finally { f.close() }
})

test('合成宿主：指针移出画板、移到画板上的界面上都算离开；按着拖出去不算', async () => {
  const sent = [], keys = new EventTarget(), host = new EventTarget(), state = { mode: 'idle', overlays: [], camera: { x: 0, y: 0, z: 1 }, interactingEmbedId: null }
  Object.assign(host, { ownerDocument: { defaultView: Object.assign(keys, { requestAnimationFrame: () => 1, cancelAnimationFrame() {} }) }, clientWidth: 800, clientHeight: 600, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }), setPointerCapture() {}, hasPointerCapture: () => true, releasePointerCapture() {}, contains: () => true, style: {} })
  const interaction = { state: { get: () => state }, dispatch: input => { sent.push(input) }, setInputContext() {}, setViewport() {} }
  const controls = attachCanvasInput(host, interaction, { onError: error => { throw error } })
  const fire = (type, { owner, ...extra } = {}) => { sent.length = 0; const event = Object.assign(new Event(type, { cancelable: true }), { pointerId: 1, pointerType: 'mouse', button: 0, buttons: 0, pressure: 0, clientX: 50, clientY: 40, ...extra }); if (owner) Object.defineProperty(event, 'target', { value: { closest: selector => selector.includes(`"${owner}"`) ? {} : null } }); host.dispatchEvent(event); return sent.map(input => input.type) }
  try {
    assert.deepEqual(fire('pointermove'), ['pointer_move']); assert.deepEqual(fire('pointerleave'), ['pointer_leave']); assert.deepEqual(Object.keys(sent[0]).sort(), ['time', 'type'])
    assert.ok(fire('pointerdown', { buttons: 1 }).includes('pointer_down')); assert.deepEqual(fire('pointerleave', { buttons: 1 }), [], '按着'); fire('pointerup'); assert.deepEqual(fire('pointerleave'), ['pointer_leave'])
    for (const owner of ['text-editing', 'text-tools', 'video', 'embed']) { assert.deepEqual(fire('pointermove', { owner }), ['pointer_leave'], owner); assert.deepEqual(fire('pointerdown', { owner }), [], `${owner} 按下`); assert.deepEqual(fire('pointerup', { owner }), []) }
    fire('pointerdown', { buttons: 1 }); assert.deepEqual(fire('pointermove', { owner: 'text-tools', buttons: 1 }), [], '按着经过界面'); fire('pointerup')
    assert.deepEqual(fire('pointermove', { owner: 'canvas' }), ['pointer_move'])
  } finally { controls.dispose() }
})
