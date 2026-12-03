import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { creationFixture } from './creation-test-fixture.mjs'
import { shapeToPagePoint } from '../renderer/geometry.js'

// Dragging the dot of a selected note, as the legacy app does it (#292, N08-N10).
const content = text => ({ type: 'doc', content: [{ type: 'paragraph', ...(text ? { content: [{ type: 'text', text }] } : {}) }] })
const props = { color: 'black', richText: content('Note'), size: 'm', font: 'draw', align: 'middle', verticalAlign: 'middle', labelColor: 'black', growY: 0, fontSizeAdjustment: 1, url: '', scale: 1, textFirstEditedBy: null }
const putNote = (id, x, y, more = {}, extra = {}) => ({ type: 'put', record: { id: `shape:${id}`, typeName: 'shape', type: 'note', x, y, rotation: 0, index: 'a1', parentId: 'page:page', isLocked: false, opacity: 1, meta: {}, ...extra, props: { ...props, ...more } } })
const made = f => f.previewShapes().filter(shape => !['shape:a', 'shape:b', 'shape:f', 'shape:g', 'shape:other'].includes(shape.id))
const middle = (f, id) => shapeToPagePoint({ store: Object.fromEntries(f.previewShapes().map(r => [r.id, r])) }, id, { x: 100 * (f.session.store.get(id).props.scale || 1), y: 100 * (f.session.store.get(id).props.scale || 1) })
const close = (a, b, what) => { for (const key of Object.keys(b)) assert.ok(Math.abs(a[key] - b[key]) < 1e-6, `${what} ${key}: ${a[key]} != ${b[key]}`) }
const settled = async f => { for (let i = 0; i < 20 && f.session.state.get().isSubmitting; i++) await new Promise(resolve => setTimeout(resolve)) }
const dot = (f, id) => f.interaction.state.get().overlays.find(o => o.kind === 'note').handles.find(h => h.id === id)

test('拖便签的圆点：过 4 像素才在指针下长出一张，跟着走，松手写字，长出、拖动和第一次写的字一次撤销', async () => {
  for (const [side, dx, dy] of [['right', 1, 0], ['bottom', 0, 1], ['left', -1, 0], ['top', 0, -1]]) {
    const f = await creationFixture({ commands: [putNote('a', 300, 200)] })
    try {
      await f.click(400, 300)
      const { x, y } = dot(f, side)
      f.pointer('down', x, y); f.pointer('move', x + 3 * dx + dy, y + 3 * dy + dx)
      assert.equal(made(f).length, 0, `${side} 不到 4 像素`)
      f.pointer('move', x + 5 * dx + 2 * dy, y + 5 * dy + 2 * dx)
      const [note] = made(f)
      assert.ok(note, `${side} 过了 4 像素`)
      close(middle(f, note.id), { x: x + 5 * dx + 2 * dy, y: y + 5 * dy + 2 * dx }, side)
      assert.deepEqual([f.interaction.state.get().selectedIds, f.interaction.state.get().mode], [[note.id], 'dragging'])
      assert.deepEqual(f.interaction.state.get().overlays.map(o => o.kind), [], '拖着时没有选框和圆点（旧版 N11）')
      f.pointer('move', x + 150 * dx + 30, y + 150 * dy + 20)
      await f.pointer('up', x + 150 * dx + 30, y + 150 * dy + 20)
      close(middle(f, note.id), { x: x + 150 * dx + 30, y: y + 150 * dy + 20 }, side)
      assert.equal(f.interaction.state.get().textEditing.id, note.id)
      assert.equal(f.commits.length, 0, '写完字才保存')
      f.interaction.editText({ type: 'update', content: content('Hi') }); await f.interaction.editText({ type: 'finish' })
      assert.equal(f.commits.length, 1)
      assert.deepEqual(f.current().store[note.id].props.richText, content('Hi'))
      await f.session.undo(); assert.equal(f.shapes().length, 1, `${side} 一次撤销`)
      await f.session.redo(); assert.equal(f.shapes().length, 2)
    } finally { f.close() }
  }
})

test('拖出来的便签跟来源一样的颜色、大小、字体、透明度和转角，按住的地方在它正中，放大缩小也一样', async () => {
  const styled = { color: 'blue', size: 'l', font: 'mono', align: 'start', verticalAlign: 'start', labelColor: 'red', growY: 30, textFirstEditedBy: 'user:someone' }
  for (const [what, camera, more, extra] of [['样式', { x: 0, y: 0, z: 1 }, styled, { opacity: .5 }], ['缩到一半', { x: 300, y: 200, z: .5 }, {}, {}], ['放大两倍', { x: -150, y: -100, z: 2 }, {}, {}], ['两倍大', { x: 0, y: 0, z: 1 }, { scale: 2 }, {}], ['转了', { x: 0, y: 0, z: 1 }, {}, { rotation: .3 }]]) {
    const f = await creationFixture({ camera, commands: [putNote('a', 300, 200, more, extra)] })
    try {
      const screen = p => ({ x: (p.x + camera.x) * camera.z, y: (p.y + camera.y) * camera.z })
      const centre = middle(f, 'shape:a'), inside = screen(centre)
      await f.click(inside.x, inside.y)
      const handle = dot(f, 'right'), at = screen(handle)
      f.pointer('down', at.x, at.y); f.pointer('move', at.x + 5, at.y + 5); f.pointer('move', at.x + 40, at.y + 20)
      const [note] = made(f)
      close(middle(f, note.id), { x: handle.x + 40 / camera.z, y: handle.y + 20 / camera.z }, what)
      const source = f.session.store.get('shape:a')
      assert.deepEqual([note.rotation, note.opacity, note.parentId, note.props.growY, note.props.textFirstEditedBy], [source.rotation, source.opacity, 'page:page', 0, null], what)
      assert.deepEqual(note.props.richText, content(''), what)
      for (const key of ['color', 'size', 'font', 'align', 'verticalAlign', 'labelColor', 'scale']) assert.equal(note.props[key], source.props[key], `${what} ${key}`)
    } finally { f.close() }
  }
})

test('拖着按 Shift 只走一个方向，Option 不复制；按住 Option 按圆点不算圆点', async () => {
  const f = await creationFixture({ commands: [putNote('a', 300, 200)] })
  try {
    await f.click(400, 300)
    f.pointer('down', 500, 300); f.pointer('move', 510, 305, { shiftKey: true })
    close(f.session.store.get(made(f)[0].id), { x: 410, y: 200 }, 'Shift')
    f.pointer('move', 620, 360, { shiftKey: true }); close(f.session.store.get(made(f)[0].id), { x: 520, y: 200 }, 'Shift')
    f.pointer('move', 620, 360, { altKey: true })
    assert.equal(made(f).length, 1, 'Option 不复制'); close(made(f)[0], { x: 520, y: 260 }, 'Option')
    await f.pointer('up', 620, 360)
    await f.key('Escape'); await settled(f)
  } finally { f.close() }
  for (const [what, moves] of [['点', []], ['拖', [[505, 305], [510, 305]]]]) {
    const g = await creationFixture({ commands: [putNote('a', 300, 200)] })
    try {
      await g.click(400, 300)
      g.pointer('down', 500, 300, { altKey: true })
      for (const [x, y] of moves) g.pointer('move', x, y, { altKey: true })
      await g.pointer('up', ...(moves.at(-1) || [500, 300]), { altKey: true }); await settled(g)
      assert.equal(g.interaction.state.get().textEditing, null, `Option ${what}不写字`)
      if (!moves.length) assert.deepEqual([g.shapes().length, g.interaction.state.get().selectedIds], [1, ['shape:a']], 'Option 点圆点什么都不做')
      else { assert.equal(g.shapes().length, 2, 'Option 拖是复制这张便签'); close(g.shapes()[1], { x: 310, y: 205 }, 'Option 拖') }
    } finally { g.close() }
  }
})

// Legacy N08/N12: Escape leaves the new note; the focus leaving does not stop the drag
// there, but here it stops every drag, and the new note stays as with Escape.
test('拖着按 Escape、指针被收走或焦点离开画布：新便签留在那里、选着、不写字，算一次改动；之后松手不再动它', async () => {
  for (const [what, stop] of [['Escape', f => f.key('Escape')], ['指针被收走', f => f.pointer('cancel', 620, 330)], ['焦点离开', f => f.interaction.setInputContext({ owner: 'form' })]]) {
    const f = await creationFixture({ commands: [putNote('a', 300, 200)] })
    try {
      await f.click(400, 300)
      f.pointer('down', 500, 300); f.pointer('move', 510, 305); f.pointer('move', 620, 330)
      const [note] = made(f)
      await stop(f); await settled(f)
      assert.deepEqual([f.interaction.state.get().selectedIds, f.interaction.state.get().mode, f.interaction.state.get().textEditing], [[note.id], 'idle', null], what)
      f.pointer('move', 640, 340); await f.pointer('up', 640, 340); await settled(f)
      assert.equal(f.commits.length, 1, what)
      close(f.current().store[note.id], { x: 520, y: 230 }, what)
      await f.session.undo(); assert.equal(f.shapes().length, 1, what)
    } finally { f.close() }
  }
})

test('靠近别的便签的邻位吸过去；邻位被占也照样拖出一张；不到 4 像素是点，进邻位那张', async () => {
  const f = await creationFixture({ commands: [putNote('a', 300, 200), putNote('b', 760, 230, {}, { index: 'a2' })] })
  try {
    await f.click(400, 300)
    f.pointer('down', 500, 300); f.pointer('move', 510, 305); f.pointer('move', 615, 310)
    close(made(f)[0], { x: 515, y: 210 }, '还远')
    f.pointer('move', 655, 333); close(made(f)[0], { x: 550, y: 230 }, '吸到 b 的左边')
    await f.key('Escape'); await settled(f)
  } finally { f.close() }
  const g = await creationFixture({ commands: [putNote('a', 300, 200), putNote('b', 510, 200, {}, { index: 'a2' })] })
  try {
    await g.click(400, 300)
    g.pointer('down', 500, 300); g.pointer('move', 503, 302); await g.pointer('up', 503, 302)
    assert.deepEqual([g.interaction.state.get().textEditing.id, made(g).length], ['shape:b', 0], '点是进邻位那张')
    await g.key('Escape'); await settled(g)
    await g.click(400, 300)
    g.pointer('down', 500, 300); g.pointer('move', 510, 305); g.pointer('move', 600, 330)
    assert.equal(made(g).length, 1, '拖照样长出一张'); close(made(g)[0], { x: 500, y: 230 }, '邻位被占')
  } finally { g.close() }
})

test('画框里的便签拖出的一张先在画框里，拖出画框归到画板；组里的一张留在组里', async () => {
  const f = await creationFixture({ commands: [{ type: 'create_shape', id: 'shape:f', shapeType: 'frame', x: 200, y: 100, props: { w: 500, h: 450, name: 'f' } }, putNote('a', 100, 100, {}, { parentId: 'shape:f' })] })
  try {
    await f.click(400, 300)
    f.pointer('down', 500, 300); f.pointer('move', 505, 305); f.pointer('move', 560, 330)
    const [note] = made(f)
    assert.equal(note.parentId, 'shape:f'); close(note, { x: 260, y: 130 }, '画框里')
    f.pointer('move', 820, 330); assert.equal(f.session.store.get(note.id).parentId, 'page:page')
    await f.pointer('up', 820, 330)
    f.interaction.editText({ type: 'update', content: content('Out') }); await f.interaction.editText({ type: 'finish' })
    assert.deepEqual([f.current().store[note.id].parentId, f.current().store[note.id].x, f.commits.length], ['page:page', 720, 1])
    await f.session.undo(); assert.equal(f.shapes().length, 2)
  } finally { f.close() }
  const g = await creationFixture({ commands: [putNote('a', 300, 200), { type: 'create_shape', id: 'shape:other', shapeType: 'geo', x: 300, y: 450, props: { w: 80, h: 80 } }, { type: 'group_shapes', ids: ['shape:a', 'shape:other'], groupId: 'shape:g' }] })
  try {
    await g.click(400, 300); g.wait(); await g.click(400, 300)
    assert.deepEqual([g.interaction.state.get().selectedIds, g.interaction.state.get().textEditing], [['shape:a'], null])
    g.pointer('down', 500, 300); g.pointer('move', 505, 305); g.pointer('move', 560, 330)
    assert.equal(made(g)[0].parentId, 'shape:g')
  } finally { g.close() }
})

test('按下以后来源便签或它的画框被别处改了、锁上，拖不出新便签；来源改了也点不出', async () => {
  const framed = [{ type: 'create_shape', id: 'shape:f', shapeType: 'frame', x: 0, y: 0, props: { w: 900, h: 700, name: 'f' } }, putNote('a', 300, 200, {}, { parentId: 'shape:f' })]
  // A click while the frame is locked left its gesture open, and nothing could be pressed
  // after it (#306).
  for (const [id, changes, moves] of [['a', { props: { color: 'red' } }, []], ['a', { props: { color: 'red' } }, [[510, 305], [600, 330]]], ['a', { isLocked: true }, [[510, 305], [600, 330]]], ['f', { isLocked: true }, [[510, 305], [600, 330]]], ['f', { isLocked: true }, []]]) {
    const f = await creationFixture({ commands: framed })
    try {
      await f.click(400, 300)
      f.pointer('down', 500, 300)
      await f.remote([{ type: 'update', id: `shape:${id}`, changes }])
      for (const [x, y] of moves) f.pointer('move', x, y)
      await f.pointer('up', ...(moves.at(-1) || [500, 300])); await settled(f)
      const what = `${id} ${JSON.stringify(changes)} ${moves.length ? '拖' : '点'}`
      assert.deepEqual([made(f).length, f.interaction.state.get().textEditing, f.session.state.get().isGestureActive], [0, null, false], what)
      await f.click(100, 650)
      assert.deepEqual([f.interaction.state.get().lastError, f.session.state.get().isGestureActive], [null, false], `${what} 之后再点`)
    } finally { f.close() }
  }
})

test('松手时已经离开 4 像素、中间没收到移动，也是拖出一张', async () => {
  const f = await creationFixture({ commands: [putNote('a', 300, 200)] })
  try {
    await f.click(400, 300)
    f.pointer('down', 500, 300); await f.pointer('up', 620, 330)
    const [note] = made(f)
    close(note, { x: 520, y: 230 }, '松手处'); assert.equal(f.interaction.state.get().textEditing.id, note.id)
  } finally { f.close() }
})
