// What a press means while a result is still to be seen, by the tool that meets it, and what
// does not wait (#819). Every reply is held until the test lets it go.
import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { b64Vecs } from '@tldraw/tlschema'
import { imageGrid } from './renderer-preview/image-fixtures.js'
import { board, turn } from './held-input-fixture.mjs'

// Only the select tool takes hold of things: with the others a press means the place on the board.
const kind = (f, type) => f.shapes().filter(shape => shape.type === type)

test('画错一笔、⌘Z、马上在原处重画：新的一笔在', async t => {
  const { f, press, drag, undo, hold, open, done } = await board(t)
  press('d')
  drag(500, 400, 60, 20)
  await done()
  const [wrong] = kind(f, 'draw')
  hold()
  undo()
  drag(502, 401, 40, 50)
  await open()
  assert.equal(kind(f, 'draw').length, 1)
  assert.notEqual(kind(f, 'draw')[0].id, wrong.id)
})

test('画错一个方框、⌘Z、马上在原处重画：新的方框在', async t => {
  const { f, press, drag, undo, hold, open, done } = await board(t)
  press('r')
  drag(500, 400, 60, 50)
  await done()
  f.interaction.setTool('geo')
  hold()
  undo()
  drag(500, 400, 90, 80)
  await open()
  assert.equal(kind(f, 'geo').length, 4)
})

test('在被撤销挪走的框上画线：线画在按下的地方', async t => {
  const { f, press, drag, undo, hold, open, done } = await board(t)
  drag(140, 130, 460, 300)
  await done()
  press('d')
  hold()
  undo()
  drag(600, 430, 40, 0)
  await open()
  const [line] = kind(f, 'draw')
  assert.deepEqual([Math.round(line.x), Math.round(line.y)], [600, 430])
})

test('橡皮从撤销掉的那个上面划过去：别的照样擦掉', async t => {
  const { f, press, drag, undo, hold, open, done, at } = await board(t)
  f.interaction.setTool('geo')
  drag(500, 100, 60, 50)
  await done()
  press('e')
  hold()
  undo()
  f.wait()
  f.pointer('down', 500, 125)
  f.pointer('move', 420, 125)
  f.pointer('move', 310, 125)
  f.pointer('up', 310, 125)
  await open()
  assert.equal(at('b'), undefined)
})

test('抓手工具下 ⌘Z、按 V、点框：选中它，画板不动', async t => {
  const { f, chosen, press, drag, undo, hold, open, done } = await board(t)
  drag(140, 130, 30, 0)
  await done()
  press('h')
  hold()
  undo()
  press('v')
  drag(340, 130, 10, 0)
  await open()
  assert.deepEqual([chosen(), f.interaction.state.get().camera.x], [['b'], 0])
})

test('换成抓手排在队里时拖一下：拖多少画板走多少', async t => {
  const { f, press, drag, undoing, open } = await board(t)
  await undoing()
  press('v')
  press('h')
  f.wait()
  f.pointer('down', 600, 500)
  for (const x of [620, 640, 660]) f.pointer('move', x, 500)
  f.pointer('up', 660, 500)
  await open()
  assert.equal(f.interaction.state.get().camera.x, 60)
})

test('撤销后马上从空白处框选：框得到', async t => {
  const { chosen, drag, undo, hold, open, done } = await board(t)
  drag(140, 130, 30, 0)
  await done()
  hold()
  undo()
  drag(60, 60, 340, 120)
  await open()
  assert.deepEqual(chosen().sort(), ['a', 'b'])
})

test('激光笔按下后才有东西留下：抬起照样放行，线不留在画板上', async t => {
  const { f, press, undoing, open } = await board(t)
  press('k')
  await undoing()
  f.pointer('down', 600, 500)
  press('v')
  f.pointer('move', 640, 520)
  f.pointer('up', 640, 520)
  const state = () => f.interaction.state.get()
  assert.deepEqual([state().mode, state().needsFrame, state().toolId], ['idle', true, 'laser'])
  await open()
  assert.equal(state().toolId, 'select')
})

for (const [name, start, stop] of [
  ['按着空格', f => f.key(' ', { code: 'Space' }), f => f.key(' ', { code: 'Space' }, 'key_up')],
  ['中键平移中', f => f.pointer('down', 700, 500, { button: 1, buttons: 4 }), f => f.pointer('up', 700, 500, { button: 1, buttons: 0 })],
]) test(`${name}时结果回来：留着的点击等松开再做，不当成拖画板`, async t => {
  const { f, chosen, click, undoing, open, done } = await board(t)
  await undoing()
  click(340, 130)
  start(f)
  await open(200)
  assert.deepEqual(chosen(), ['a'], '还没松手，先不放回')
  stop(f)
  await done()
  assert.deepEqual([chosen(), f.interaction.state.get().camera.x], [['b'], 0])
})

test('放回的某一下打开了文字编辑：后面的点击关掉它以后，按键照做', async t => {
  const { f, at, click, press, undoing, open } = await board(t)
  await undoing()
  click(240, 290)
  click(240, 290)
  // By the other box's corner: a press on its words would go on to edit them.
  click(308, 108)
  press('Delete')
  await open()
  assert.deepEqual([at('b'), Boolean(at('c')), f.interaction.state.get().textEditing], [undefined, true, null])
})

// Nothing kept is thinned: with moves left out a stroke, or the eraser's way, would be another.
const points = line => line.props.segments.flatMap(segment => b64Vecs.decodePoints(segment.path))
const turns = list => list.filter((p, i) => i > 1 && Math.sign(p.y - list[i - 1].y) !== Math.sign(list[i - 1].y - list[i - 2].y)).length

test('长笔画：结果没回来时画四百步折线，一步不少', async t => {
  const { f, undoing, open } = await board(t)
  f.interaction.setTool('draw')
  await undoing()
  f.wait()
  f.pointer('down', 100, 400)
  for (let n = 1; n <= 400; n++) f.pointer('move', 100 + n * 2, 400 + (n % 2 ? 24 : 0))
  f.pointer('up', 900, 400)
  await open()
  assert.ok(turns(points(kind(f, 'draw')[0])) > 380)
})

test('橡皮从框外面绕过去：框不擦', async t => {
  const { f, at, undoing, open } = await board(t)
  f.interaction.setTool('eraser')
  await undoing()
  f.wait()
  f.pointer('down', 260, 60)
  // Up and over the box at 300,100 in small steps, a few hundred of them.
  for (let n = 1; n <= 150; n++) f.pointer('move', 260, 60 - n / 5)
  for (let n = 1; n <= 150; n++) f.pointer('move', 260 + n, 30)
  for (let n = 1; n <= 150; n++) f.pointer('move', 410, 30 + n)
  f.pointer('up', 410, 180)
  await open()
  assert.ok(at('b'))
})

test('留得太多：给一句提示、这一批都不做，结果回来后照常用', async t => {
  const { f, at, chosen, click, press, undoing, open } = await board(t)
  await undoing()
  click(340, 130)
  press('Delete')
  f.wait()
  f.pointer('down', 600, 500)
  for (let n = 0; n < 4100; n++) f.pointer('move', 600 + n % 50, 500)
  f.pointer('up', 600, 500)
  assert.equal(f.interaction.state.get().lastError.message, '等结果时做的操作太多，这几步没有做，请等画面更新后重做。')
  press('Delete')
  await open()
  assert.deepEqual([Boolean(at('a')), Boolean(at('b')), chosen()], [true, true, ['a']])
  click(340, 130)
  assert.deepEqual(chosen(), ['b'])
})

test('分几拍放回时：放到一半的那一笔，别的指针插不进来', async t => {
  const { f, undoing, letGo, done } = await board(t)
  f.interaction.setTool('draw')
  await undoing()
  f.wait()
  f.pointer('down', 100, 400)
  for (let n = 1; n <= 40; n++) f.pointer('move', 100 + n * 5, 400)
  f.pointer('up', 300, 400)
  // Every look at the clock is 30ms later: a stretch holds two or three moves.
  let clock = 0
  t.mock.method(performance, 'now', () => clock += 30)
  await letGo()
  while (!f.session.state.get().isGestureActive) await turn()
  assert.equal(f.interaction.isHolding(), true, '还没放完')
  f.pointer('move', 900, 700, { buttons: 0 })
  await done()
  const [line] = kind(f, 'draw')
  assert.deepEqual([line.x, Math.max(...points(line).map(p => p.x)), Math.max(...points(line).map(p => p.y))], [100, 200, 0])
})

test('放到一半又超了上限：半截的那一笔收掉，不停在按下的样子', async t => {
  const { f, undoing, letGo, done } = await board(t)
  f.interaction.setTool('draw')
  await undoing()
  f.wait()
  f.pointer('down', 100, 400)
  for (let n = 1; n <= 40; n++) f.pointer('move', 100 + n * 5, 400)
  let clock = 0
  t.mock.method(performance, 'now', () => clock += 30)
  await letGo()
  while (!f.session.state.get().isGestureActive) await turn()
  for (let n = 0; n < 4100; n++) f.pointer('move', 300 + n % 50, 400)
  f.pointer('up', 300, 400)
  await done()
  assert.deepEqual([f.session.state.get().isGestureActive, f.interaction.state.get().mode, kind(f, 'draw').length], [false, 'idle', 0])
})

test('排着删除时窗口失去焦点：照样删掉', async t => {
  const { f, at, press, undoing, open } = await board(t)
  await undoing()
  press('Delete')
  f.interaction.setInputContext({ owner: 'form' })
  await open()
  assert.equal(at('a'), undefined)
  assert.equal(f.interaction.state.get().inputContext.owner, 'form')
})

test('撤销了一次缩放、马上抓着看到的角再拉：拉的还是那个角', async t => {
  const { f, at, click, drag, undo, hold, open, done } = await board(t)
  click(340, 130)
  drag(380, 160, 60, 40)
  await done()
  assert.deepEqual([at('b').props.w, at('b').props.h].map(Math.round), [140, 100])
  hold()
  undo()
  drag(440, 200, -20, -10)
  await open()
  assert.deepEqual(['x', 'y'].map(key => at('b')[key]).concat(['w', 'h'].map(key => Math.round(at('b').props[key]))), [300, 100, 60, 50])
})

test('裁剪中撤销、马上再拉看到的角：照样裁', async t => {
  const props = { name: 'Synthetic grid', src: imageGrid, w: 240, h: 180, mimeType: 'image/svg+xml', isAnimated: false }
  const asset = { type: 'put', record: { id: 'asset:grid', typeName: 'asset', type: 'image', props, meta: {} } }
  const image = { type: 'create_shape', id: 'shape:image', shapeType: 'image', x: 600, y: 300, props: { assetId: 'asset:grid', w: 240, h: 180 } }
  const { f, at, click, press, drag, undo, hold, open, done } = await board(t, { commands: [asset, image] })
  click(720, 390)
  press('Enter')
  drag(840, 480, -60, -40)
  await done()
  assert.deepEqual([at('image').props.w, at('image').props.h], [180, 140])
  hold()
  undo()
  drag(780, 440, -20, -20)
  await open()
  assert.deepEqual([at('image').props.w, at('image').props.h], [220, 160])
})

for (const [tool, type] of [['note', 'note'], ['text', 'text']]) test(`撤销没回来时用${tool}工具点一下：落在点的地方`, async t => {
  const { f, at, click, drag, undo, hold, open, done } = await board(t)
  drag(140, 130, 30, 0)
  await done()
  f.interaction.setTool(tool)
  hold()
  undo()
  // On the box that the undo moves back.
  click(170, 130)
  await open()
  // An empty text is only previewed until something is written in it.
  const [made] = f.previewShapes().filter(shape => shape.type === type)
  assert.ok(made)
  assert.ok(Math.abs(made.x - 170) <= 101 && Math.abs(made.y - 130) <= 101, `${made.x},${made.y}`)
  assert.equal(f.interaction.state.get().textEditing?.id, made.id)
  assert.equal(at('a').x, 100)
})

test('撤销掉一笔、马上从它上面拉箭头：箭头从按下的地方起', async t => {
  const { f, drag, press, undo, hold, open, done } = await board(t)
  press('d')
  drag(600, 500, 80, 40)
  await done()
  f.interaction.setTool('arrow')
  hold()
  undo()
  drag(600, 500, 120, 60)
  await open()
  const [arrow] = kind(f, 'arrow')
  assert.deepEqual([arrow.x + arrow.props.start.x, arrow.y + arrow.props.start.y], [600, 500])
})


test('抓手按着、松手信号整个丢了：之后的点击照常，不卡住也不当成拖动', async t => {
  const { f, at, chosen, press, drag, click, undo, hold, open, done } = await board(t)
  drag(140, 130, 30, 0)
  await done()
  press('h')
  f.wait()
  f.pointer('down', 700, 500)
  f.interaction.setTool('select')
  hold()
  undo()
  click(340, 130)
  click(240, 290)
  await open()
  assert.equal(f.interaction.isHolding(), false)
  assert.deepEqual(chosen(), ['c'])
  drag(340, 130, 20, 0)
  await done()
  assert.deepEqual([at('b').x, at('c').x], [320, 200])
})
