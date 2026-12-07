import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { UiRoot } from '../ui/kit/index.js'
import { StylePanel } from '../ui/style-panel.js'
import { leaving, typedSize } from '../ui/ai-frame-size.js'
import { creationFixture } from './creation-test-fixture.mjs'
import { drawInEnglish, noChinese } from './ui-english-render.mjs'

// #441, 功能清单 C05: the AI frame's part of the style panel, as the old one's on 2026-12-05; the
// native check style-panel holds its look to the old readings. As in the old one, the panel is
// hidden under the select tool (#435), so the frame is chosen and then the rectangle tool taken.
const frame = (id, x, meta, props = {}) => ({
  type: 'create_shape', id, shapeType: 'frame', x, y: 120, props: { w: 512, h: 683, name: '合成框', color: 'blue', ...props }, meta,
})
const shapes = [frame('shape:ai', 100, { cowartAiImageHolder: true }), frame('shape:plain', 800, {}, { w: 300, h: 200 }),
  frame('shape:film', 1500, { cowartAiDraftHolder: true, cowartAiFilmHolder: true, cowartFilmDuration: 15 }, { w: 1024, h: 576 })]
const nothing = () => {}
const draw = f => renderToStaticMarkup(h(UiRoot, { theme: 'light' }, h(StylePanel, { interaction: f.interaction, theme: 'light', onError: nothing })))
const attribute = (markup, id, name) => markup.match(new RegExp(`<[^>]*data-testid="${id}"[^>]*>`))?.[0].match(new RegExp(`${name}="([^"]*)"`))?.[1]
const pressed = markup => [...markup.matchAll(/<button[^>]*>/g)].map(([tag]) => tag)
  .filter(tag => tag.includes('aria-pressed="true"')).map(tag => tag.match(/data-testid="style\.ai\.([^"]+)"/)?.[1]).filter(Boolean)
// The frames side by side, left to right: the AI image's, the plain one, the film's; the nth chosen,
// or all three, then the rectangle tool taken.
const order = ['shape:ai', 'shape:plain', 'shape:film']
const choose = async (f, which) => {
  f.interaction.setTool('select')
  if (which === 'all') f.interaction.select('all')
  else {
    f.interaction.select('first')
    for (let i = 0; i < order.indexOf(which); i++) f.interaction.select('next')
    assert.deepEqual(f.interaction.state.get().selectedIds, [which])
  }
  f.interaction.setTool('geo')
}

test('选中一个 AI 框：面板下面多「尺寸」「比例」一段，宽高、比例锁和七种比例，标出框正是的那种', async () => {
  const f = await creationFixture({ commands: shapes })
  try {
    await choose(f, 'shape:ai')
    const panel = draw(f)
    assert.match(panel, /<section class="ui-ai" data-testid="style.ai" aria-label="AI 框尺寸">/)
    assert.deepEqual([attribute(panel, 'style.ai.w', 'value'), attribute(panel, 'style.ai.h', 'value')], ['512', '683'])
    assert.equal(attribute(panel, 'style.ai.lock', 'aria-label'), '锁定宽高比例')
    assert.equal(attribute(panel, 'style.ai.lock', 'aria-pressed'), 'false')
    assert.deepEqual([...panel.matchAll(/data-testid="style\.ai\.(\d+:\d+)"/g)].map(([, id]) => id), ['1:1', '3:2', '2:3', '4:3', '3:4', '16:9', '9:16'])
    assert.deepEqual(pressed(panel), ['3:4'])
    assert.match(panel, />尺寸<.*>比例</)
    assert.match(panel, /data-testid="style\.geo"/, '上面是矩形工具的样式，同旧版')
  } finally { f.close() }
})

test('选择工具下选中 AI 框时右上角什么都没有，同旧版（#435）', async () => {
  const f = await creationFixture({ commands: shapes })
  try {
    await choose(f, 'shape:ai')
    f.interaction.setTool('select')
    assert.deepEqual(f.interaction.state.get().selectedIds, ['shape:ai'])
    assert.equal(draw(f), '<div class="ui-root" data-canvas-theme="light"></div>')
  } finally { f.close() }
})

test('比例的小框按比例画，长边 22、短边至少 8，同旧版', async () => {
  const f = await creationFixture({ commands: shapes })
  try {
    await choose(f, 'shape:ai')
    const marks = [...draw(f).matchAll(/class="ui-ai-mark" style="width:(\d+)px;height:(\d+)px"/g)].map(([, w, hh]) => `${w}×${hh}`)
    assert.deepEqual(marks, ['22×22', '22×15', '15×22', '22×16', '16×22', '22×12', '12×22'])
  } finally { f.close() }
})

test('普通画框、几个框一起选时没有这一段；影片框也有', async () => {
  const f = await creationFixture({ commands: shapes })
  try {
    await choose(f, 'shape:plain')
    assert.doesNotMatch(draw(f), /style\.ai/)
    await choose(f, 'all')
    assert.doesNotMatch(draw(f), /style\.ai/)
    await choose(f, 'shape:film')
    assert.deepEqual(pressed(draw(f)), ['16:9'])
  } finally { f.close() }
})

test('按比例和锁：改的是这个框，一次一步撤销；锁上以后按钮写「解除」，改宽高跟着比例走', async () => {
  const f = await creationFixture({ commands: shapes })
  try {
    await choose(f, 'shape:ai')
    const size = () => { const { w, h: height } = f.session.store.get('shape:ai').props; return [w, height] }
    await f.interaction.editAiFrameSize({ type: 'preset', preset: '16:9' })
    assert.deepEqual(size(), [1024, 576])
    assert.deepEqual(pressed(draw(f)), ['16:9'])
    await f.interaction.editAiFrameSize({ type: 'lock', locked: true })
    const panel = draw(f)
    assert.equal(attribute(panel, 'style.ai.lock', 'aria-label'), '解除宽高比例锁定')
    assert.deepEqual(pressed(panel), ['lock', '16:9'])
    // What a field does: pressed it starts, typed it previews, left it keeps.
    await f.interaction.editAiFrameSize({ type: 'start' })
    await f.interaction.editAiFrameSize({ type: 'update', w: 512 })
    const typing = draw(f)
    assert.deepEqual([attribute(typing, 'style.ai.w', 'value'), attribute(typing, 'style.ai.h', 'value')], ['512', '288'], '锁着时另一边跟着变')
    assert.deepEqual(size(), [1024, 576], '打字时只是预览，没写进画板')
    await f.interaction.editAiFrameSize({ type: leaving('512', false) })
    assert.deepEqual(size(), [512, 288])
    await f.interaction.undo()
    assert.deepEqual(size(), [1024, 576])
    await f.interaction.undo(); await f.interaction.undo()
    assert.deepEqual(size(), [512, 683])
  } finally { f.close() }
})

test('输入框的规则：正数才算尺寸；Esc 或留下的不是尺寸就放回，否则留下', () => {
  assert.deepEqual(['1024', ' 77 ', '0', '-5', '', 'abc', '1e3'].map(typedSize), [1024, 77, null, null, null, null, 1000])
  assert.equal(leaving(null, false), 'finish')
  assert.equal(leaving('640', false), 'finish')
  assert.equal(leaving('640', true), 'cancel')
  assert.equal(leaving('', false), 'cancel')
  assert.equal(leaving('abc', false), 'cancel')
})

test('画笔在手、框还选着时这一段也在，按比例改得到框，同旧版（#435）；换工具时打到一半的尺寸放回', async () => {
  const f = await creationFixture({ commands: shapes })
  try {
    await choose(f, 'shape:ai')
    f.interaction.setTool('draw')
    assert.equal(f.interaction.getAiFrameSize().available, true)
    const panel = draw(f)
    for (const id of ['style.ai.w', 'style.ai.h', 'style.ai.lock', 'style.ai.1:1', 'style.ai.9:16']) {
      assert.doesNotMatch(panel.match(new RegExp(`<[^>]*data-testid="${id}"[^>]*>`))[0], /disabled=""/, `${id} 能按`)
    }
    await f.interaction.editAiFrameSize({ type: 'preset', preset: '1:1' })
    assert.deepEqual(f.session.store.get('shape:ai').props.w, 512)
    assert.deepEqual(f.session.store.get('shape:ai').props.h, 512)
    await f.interaction.editAiFrameSize({ type: 'start' })
    await f.interaction.editAiFrameSize({ type: 'update', w: 300 })
    f.interaction.setTool('geo')
    assert.equal(f.interaction.getAiFrameSize().w, 512, '换工具放回草稿')
    assert.equal(f.session.store.get('shape:ai').props.w, 512)
  } finally { f.close() }
})

test('界面语言是英文时，AI 框尺寸一段是英文，没有一个中文字（#538）', async () => {
  const f = await creationFixture({ commands: shapes })
  try {
    await choose(f, 'shape:ai')
    const panel = drawInEnglish(f.interaction, h(UiRoot, { theme: 'light' },
      h(StylePanel, { interaction: f.interaction, theme: 'light', onError: nothing })))
    noChinese(panel)
    assert.match(panel, /aria-label="AI Frame Size"/)
    assert.match(panel, />Size<.*>Aspect Ratio</)
    assert.equal(attribute(panel, 'style.ai.lock', 'aria-label'), 'Lock Aspect Ratio')
    assert.equal(attribute(panel, 'style.ai.w', 'aria-label'), 'AI Frame Width')
  } finally { f.close() }
})
