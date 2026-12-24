import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { creationFixture } from './creation-test-fixture.mjs'

const twice = async (f, x, y) => { await f.click(x, y); await f.click(x, y) }
const kinds = shapes => shapes.map(shape => shape.type)

test('空处双击：界面接手了就给它屏幕上的点，不打字；放手后照旧打字', async () => {
  const f = await creationFixture()
  try {
    const pressed = []
    const release = f.interaction.takeBlankDoubleClick(point => pressed.push(point))
    await twice(f, 300, 200)
    assert.deepEqual(pressed, [{ x: 300, y: 200 }])
    assert.deepEqual(kinds(f.previewShapes()), [])
    assert.equal(f.interaction.state.get().textEditing, null)
    release()
    f.wait()
    await twice(f, 300, 200)
    assert.equal(pressed.length, 1)
    assert.equal(f.interaction.state.get().textEditing?.kind, 'text')
  } finally { f.close() }
})

test('双击在画线上照旧打字，不归界面的菜单', async () => {
  const points = { a1: { id: 'a1', index: 'a1', x: 0, y: 0 }, a2: { id: 'a2', index: 'a2', x: 400, y: 0 } }
  const f = await creationFixture({ commands: [{ type: 'create_shape', id: 'shape:line', shapeType: 'line', x: 100, y: 300, props: { points } }] })
  try {
    const pressed = []
    f.interaction.takeBlankDoubleClick(point => pressed.push(point))
    await twice(f, 300, 300)
    assert.deepEqual(pressed, [])
    assert.equal(f.interaction.state.get().textEditing?.kind, 'text')
  } finally { f.close() }
})

test('在给出的点上放便签、画框、AI 图片框，工具用完回到选择', async () => {
  for (const [kind, type] of [['note', 'note'], ['frame', 'frame'], ['ai-image', 'frame']]) {
    const f = await creationFixture()
    try {
      f.interaction.setCreationOptions({ toolLocked: true })
      await f.interaction.createAt(kind, { x: 600, y: 400 })
      const [made] = f.previewShapes()
      assert.equal(made?.type, type, kind)
      const { w = 200, h = 200 } = made.props
      assert.deepEqual([Math.round(made.x + w / 2), Math.round(made.y + h / 2)], [600, 400], `${kind} 以那一点为中心`)
      assert.equal(f.interaction.state.get().toolId, 'select', kind)
      assert.deepEqual(f.interaction.state.get().selectedIds, [made.id], kind)
    } finally { f.close() }
  }
})

test('在给出的点上打字，视角移动过也落在那一点', async () => {
  const f = await creationFixture()
  try {
    f.interaction.dispatch({ type: 'wheel', time: 1, point: { x: 0, y: 0 }, delta: { x: -100, y: -50 } })
    const camera = f.interaction.state.get().camera
    f.interaction.createAt('text', { x: 500, y: 300 })
    const [made] = f.previewShapes()
    assert.equal(made?.type, 'text')
    assert.ok(Math.abs(made.x - (500 / camera.z - camera.x)) < 1e-6, `${made.x}`)
    assert.equal(f.interaction.state.get().textEditing?.id, made.id)
  } finally { f.close() }
})

test('放图片在给出的点上叫出宿主的选文件，正在打字时不叫', async () => {
  const chosen = []
  const f = await creationFixture({ chooseMedia: point => chosen.push(point) })
  try {
    f.interaction.createAt('picture', { x: 40, y: 50 })
    assert.deepEqual(chosen, [{ x: 40, y: 50 }])
    // Words being typed keep pictures off the board until they are done, as ⌘U waits (#400).
    f.interaction.createAt('text', { x: 500, y: 300 })
    assert.equal(f.interaction.createAt('picture', { x: 40, y: 50 }), false)
    assert.equal(chosen.length, 1)
  } finally { f.close() }
})

test('没开的工具放不出东西', async () => {
  const f = await creationFixture({ toolIds: ['select', 'hand'] })
  try {
    assert.equal(f.interaction.createAt('note', { x: 1, y: 1 }), false)
    assert.deepEqual(kinds(f.previewShapes()), [])
  } finally { f.close() }
})
