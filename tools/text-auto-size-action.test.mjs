import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { creationFixture } from './creation-test-fixture.mjs'

// #549 (E07): the menus' 自动大小, as the old app's 切换自动大小 on 2026-12-07 (offscreen readings on a
// synthetic board): offered only with one text of fixed width chosen, not with an auto-sized one,
// two texts or a text and another shape; pressed, the text follows its words again, still chosen,
// and one undo takes it back.
const text = (id, autoSize, x = 0) => ({ type: 'create_shape', id, shapeType: 'text', x, y: 0, text: 'Alpha Beta', props: { w: 160, autoSize } })
const board = () => creationFixture({ commands: [
  text('shape:fixed', false), text('shape:fixed2', false, 300), text('shape:auto', true, 600),
  { type: 'create_shape', id: 'shape:box', shapeType: 'geo', x: 900, y: 0, props: { w: 100, h: 80 } },
] })

test('自动大小只在选中一个固定宽度文字时可用', async () => {
  const f = await board()
  try {
    const offered = ids => { f.interaction.select({ ids }); return f.interaction.canRunAction('auto-size') }
    assert.equal(offered(['shape:fixed']), true)
    assert.equal(offered(['shape:auto']), false, '已经随内容变宽的不给')
    assert.equal(offered(['shape:fixed', 'shape:fixed2']), false, '两个文字不给')
    assert.equal(offered(['shape:fixed', 'shape:box']), false, '文字和别的形状不给')
    assert.equal(offered(['shape:box']), false)
    assert.equal(offered([]), false)
  } finally { f.close() }
})

test('按下自动大小：文字随内容变宽，仍选着，一次提交，一次撤销回到固定宽度', async () => {
  const f = await board()
  try {
    f.interaction.select({ ids: ['shape:fixed'] })
    const result = await f.interaction.runAction('auto-size')
    assert.equal(result.status, 'applied')
    assert.equal(f.current().store['shape:fixed'].props.autoSize, true)
    assert.deepEqual(f.interaction.state.get().selectedIds, ['shape:fixed'])
    assert.equal(f.commits.length, 1)
    assert.equal(f.interaction.canRunAction('auto-size'), false, '变宽以后菜单里不再有这一行')
    await f.session.undo()
    assert.equal(f.current().store['shape:fixed'].props.autoSize, false)
    assert.equal(f.current().store['shape:fixed'].props.w, 160)
  } finally { f.close() }
})

test('锁定的固定宽度文字不给自动大小', async () => {
  const f = await board()
  try {
    f.interaction.select({ ids: ['shape:fixed'] })
    await f.interaction.runAction('toggle-lock')
    f.interaction.select({ ids: ['shape:fixed'] })
    assert.equal(f.interaction.canRunAction('auto-size'), false)
  } finally { f.close() }
})
