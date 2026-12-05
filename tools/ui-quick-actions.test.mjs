import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { UiRoot } from '../ui/kit/index.js'
import { QuickActions } from '../ui/quick-actions.js'
import { actionsAvailable } from '../ui/actions-menu.js'
import { creationFixture } from './creation-test-fixture.mjs'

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
    const read = () => { const s = actionsAvailable(f.interaction); return [s.slice(0, 4), s.slice(4, 8), s.slice(8, 12), s.slice(12, 16), s.slice(16)] }
    assert.deepEqual(read(), ['0000', '0000', '0000', '0000', '0000g'], '没选中：全灰')
    await f.click(150, 150)
    assert.deepEqual(read(), ['0000', '0000', '0000', '1111', '1110g'], '一个：层级、旋转、编辑链接')
    await f.click(450, 150, { shiftKey: true })
    assert.deepEqual(read(), ['1111', '1111', '0000', '1111', '1101g'], '两个：加上对齐、拉伸、组合，没有编辑链接')
    f.interaction.select('all')
    assert.deepEqual(read(), ['1111', '1111', '1111', '1111', '1101g'], '三个：全亮，除了编辑链接')
    await f.interaction.runAction('group')
    assert.deepEqual(read(), ['0000', '0000', '0000', '1111', '1101u'], '一个组：最后一格是解组')
  } finally { f.close() }
})
