import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { UiRoot } from '../ui/kit/index.js'
import { QuickActions } from '../ui/quick-actions.js'
import { actionsAvailable, tabFromEmptyPanel } from '../ui/actions-menu.js'
import { creationFixture } from './creation-test-fixture.mjs'
import { drawInEnglish, noChinese } from './ui-english-render.mjs'

// #439: the rules the old quick buttons and 操作 panel were read to follow on 2026-12-05; the
// native check holds the new ones to the old readings and steps.
const geo = (name, x, y) => ({ type: 'create_shape', id: `shape:${name}`, shapeType: 'geo', x, y, props: { w: 160, h: 110 } })
const shapes = [geo('a', 100, 100), geo('b', 400, 100), geo('c', 250, 400)]
const nothing = () => {}
const draw = f => renderToStaticMarkup(h(UiRoot, null, h(QuickActions, { interaction: f.interaction, onError: nothing })))
const disabled = (markup, id) => [...markup.matchAll(/<button[^>]*>/g)].some(([tag]) => tag.includes(`"quick-actions.${id}"`) && tag.includes('disabled=""'))

test('一排「快捷操作」：撤销、重做、删除、复制副本带快捷键的名字，最后是打开面板的「操作」', async () => {
  const f = await creationFixture({ commands: shapes })
  try {
    const row = draw(f)
    assert.match(row, /<div[^>]*role="toolbar"[^>]*aria-label="快捷操作"/)
    const names = [...row.matchAll(/<button[^>]*>/g)].map(([tag]) => [tag.match(/data-testid="[a-z-]+\.([a-z]+)"/)[1], tag.match(/aria-label="([^"]*)"/)[1]])
    assert.deepEqual(names, [['undo', '撤销 — ⌘ Z'], ['redo', '重做 — ⌘ ⇧ Z'], ['delete', '删除 — ⌫'],
      ['duplicate', '复制副本 — ⌘ D'], ['button', '操作']])
    assert.match(row, /aria-haspopup="dialog"[^>]*data-testid="actions-menu.button"|data-testid="actions-menu.button"[^>]*aria-haspopup="dialog"/)
  } finally { f.close() }
})

test('没东西可做的按钮变灰：刚打开全灰；选中后删除、复制副本亮；改过以后撤销亮，撤销后重做亮', async () => {
  const f = await creationFixture({ commands: shapes })
  try {
    const grey = () => ['undo', 'redo', 'delete', 'duplicate'].filter(id => disabled(draw(f), id))
    assert.deepEqual(grey(), ['undo', 'redo', 'delete', 'duplicate'])
    await f.click(150, 150)
    assert.deepEqual(grey(), ['undo', 'redo'], '只是选中不算改动，撤销不亮（ADR 0019，旧版选中就亮）')
    await f.interaction.runAction('nudge-right')
    assert.deepEqual(grey(), ['redo'])
    await f.interaction.undo()
    assert.deepEqual(grey(), ['undo'])
  } finally { f.close() }
})

// The old panel's greying, read for nothing, one, two and three objects and one group chosen.
test('操作面板按选中内容变灰，和旧版一样：对齐拉伸要两个，分布堆排要三个，组合要两个，单选一个组时变成解组', async () => {
  const f = await creationFixture({ commands: shapes })
  try {
    const order = ['reorder-back', 'reorder-backward', 'reorder-forward', 'reorder-front', 'rotate-counterclockwise', 'rotate-clockwise', 'link']
    const one = order, two = ['align-left', 'align-center-horizontal', 'align-right', 'stretch-x', 'align-top', 'align-center-vertical', 'align-bottom',
      'stretch-y', ...order.slice(0, -1), 'group']
    const three = [...two.slice(0, 8), 'distribute-x', 'distribute-y', 'stack-x', 'stack-y', ...two.slice(8)]
    const read = () => [actionsAvailable(f.interaction), f.interaction.groupingAction()]
    assert.deepEqual(read(), [[], 'group'], '没选中：全灰')
    await f.click(150, 150)
    assert.deepEqual(read(), [one, 'group'], '一个：层级、旋转、编辑链接')
    await f.click(450, 150, { shiftKey: true })
    assert.deepEqual(read(), [two, 'group'], '两个：加上对齐、拉伸、组合，没有编辑链接')
    f.interaction.select('all')
    assert.deepEqual(read(), [three, 'group'], '三个：全亮，除了编辑链接')
    await f.interaction.runAction('group')
    assert.deepEqual(read(), [[...order.slice(0, -1), 'group'], 'ungroup'], '一个组：最后一格是解组')
  } finally { f.close() }
})

test('界面语言是英文时，快捷按钮的名字都是英文，没有一个中文字（#538）', async () => {
  const f = await creationFixture({ commands: shapes })
  try {
    const row = drawInEnglish(f.interaction, h(UiRoot, null, h(QuickActions, { interaction: f.interaction, onError: nothing })))
    noChinese(row)
    for (const name of ['Quick Actions', 'Undo', 'Redo', 'Delete', 'Duplicate', 'Actions']) assert.match(row, new RegExp(`aria-label="${name}`))
  } finally { f.close() }
})

test('面板里没东西可按时按 Tab：焦点先回“操作”按钮，让浏览器从那儿接着走；有东西可按、⇧Tab、组合键都不管', () => {
  const tried = (key, { nothing = true, ...held } = {}) => {
    let focused = 0
    const panel = { querySelector: () => nothing ? null : {} }
    tabFromEmptyPanel({ current: { focus: () => focused++ } })({ key, currentTarget: panel, ...held })
    return focused
  }
  assert.equal(tried('Tab'), 1)
  assert.equal(tried('Tab', { nothing: false }), 0, '选了东西时走法不变')
  for (const held of ['shiftKey', 'altKey', 'ctrlKey', 'metaKey']) assert.equal(tried('Tab', { [held]: true }), 0, held)
  for (const key of ['Escape', 'Enter', 'ArrowRight']) assert.equal(tried(key), 0, key)
})
