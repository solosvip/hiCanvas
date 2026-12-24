import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import postcss from 'postcss'
import { StudioUi } from '../ui/studio/index.js'
import { dockPlace, numberedIds, penChoices, shownMembers } from '../ui/studio/dock-model.js'
import { panelStyles } from '../ui/style-panel-model.js'
import { openingOptions } from '../src/new-editor/opening.js'
import { creationFixture } from './creation-test-fixture.mjs'
import { noChinese } from './ui-english-render.mjs'

// #946: the studio interface's first part, over the same editing layer as the default one: the tools at
// the foot of the board, what the tool in hand will draw, the minimap and the zoom. Its rules and what
// it shows for what the editor holds; presses, keys and looks in a real window are studio-check's.
const draw = f => renderToStaticMarkup(h(StudioUi, { interaction: f.interaction, navigate: () => {}, attachMinimap: () => {} }))
const buttons = markup => [...markup.matchAll(/<button[^>]*>/g)].map(([tag]) => ({
  id: tag.match(/data-testid="([^"]*)"/)?.[1], name: tag.match(/aria-label="([^"]*)"/)?.[1], chosen: tag.includes('aria-pressed="true"'),
}))
const dock = markup => buttons(markup.slice(markup.indexOf('class="st-dock"')))

test('只有地址里写 ?ui=studio 才用工作室界面', () => {
  assert.equal(openingOptions({ search: '?ui=studio' }).studioUi, true)
  assert.equal(openingOptions({ search: '?conversation=a&ui=studio&lang=en' }).studioUi, true)
  for (const search of ['', '?ui=default', '?ui=minimal', '?ui=Studio']) assert.equal(openingOptions({ search }).studioUi, false, search)
})

test('工具条从左到右：选择、放图片、画框、矩形、画笔、文字、便签、四个 AI 框；还没做到的标注不摆按钮', async () => {
  const f = await creationFixture()
  try {
    const markup = draw(f)
    assert.match(markup, /class="ui-root st-root"/)
    assert.match(markup, /class="st-dock" role="toolbar" aria-label="工具"/)
    assert.deepEqual(dock(markup).map(item => [item.id, item.name]), [
      ['tools.select', '选择'], ['tools.asset', '放图片'], ['tools.frame', '画框'], ['tools.rectangle', '矩形'], ['tools.draw', '画笔'],
      ['tools.text', '文字'], ['tools.note', '便签'],
      ['tools.ai-image', 'AI 图片'], ['tools.ai-draft', 'AI 网页'], ['tools.ai-film', 'AI 影片'], ['tools.ai-slides', 'AI 幻灯片'],
    ])
    assert.doesNotMatch(markup, /annotation/)
    assert.deepEqual(dock(markup).filter(item => item.chosen).map(item => item.id), ['tools.select'])
    f.interaction.setTheme({ preference: 'dark' })
    assert.match(draw(f), /data-canvas-theme="dark"/)
  } finally { f.close() }
})

test('成组的钮摆手里的那个：按键换成椭圆形、直线、橡皮，钮跟着换，并且亮着', async () => {
  const f = await creationFixture()
  try {
    for (const [button, place] of [[{ toolId: 'geo', geo: 'ellipse' }, 3], [{ toolId: 'line' }, 3], [{ toolId: 'eraser' }, 4], [{ toolId: 'hand' }, 0]]) {
      await f.interaction.pressToolbarButton(button)
      const item = dock(draw(f))[place]
      assert.deepEqual([item.id, item.chosen], [`tools.${button.geo ?? button.toolId}`, true])
    }
  } finally { f.close() }
})

test('记住上次用的：手里换到别的组以后，这一组的钮还是刚才那个；刚打开时是第一个', () => {
  const first = shownMembers(null, 'select')
  assert.deepEqual(first, { hand: 'select', shape: 'rectangle', pen: 'draw' })
  const star = shownMembers(first, 'star')
  assert.deepEqual(shownMembers(star, 'highlight'), { hand: 'select', shape: 'star', pen: 'highlight' })
  assert.deepEqual(shownMembers(shownMembers(star, 'highlight'), 'text'), { hand: 'select', shape: 'star', pen: 'highlight' })
})

test('数字键 1–9 和 0 按工具条从左到右前十个钮，成组的按它摆着的那个', () => {
  assert.deepEqual(numberedIds(shownMembers(null, 'select')),
    ['select', 'asset', 'frame', 'rectangle', 'draw', 'text', 'note', 'ai-image', 'ai-draft', 'ai-film'])
  assert.deepEqual(numberedIds(shownMembers({ hand: 'hand', shape: 'arrow', pen: 'laser' }, 'note')),
    ['hand', 'asset', 'frame', 'arrow', 'laser', 'text', 'note', 'ai-image', 'ai-draft', 'ai-film'])
})

test('工具条站在中间；左下角那条挡着就往右让；两个并排放不下时回到中间，那条挪到上面', () => {
  const size = { dock: 300, strip: 100, edge: 12 }
  assert.deepEqual(dockPlace({ width: 1280, ...size }), { raised: false, shift: 0 })
  assert.deepEqual(dockPlace({ width: 500, ...size }), { raised: false, shift: 24 })
  assert.deepEqual(dockPlace({ width: 436, ...size }), { raised: false, shift: 56 })
  assert.deepEqual(dockPlace({ width: 435, ...size }), { raised: true, shift: 0 })
  assert.deepEqual(dockPlace({ width: 320, ...size, strip: 0 }), { raised: false, shift: 0 })
})

test('画笔旁边挑的：八个颜色、四档尺寸，只有形状另有填不填；只出编辑层给这个工具的；不画东西的工具没有', async () => {
  const f = await creationFixture()
  try {
    const offered = async button => {
      await f.interaction.pressToolbarButton(button)
      const choices = penChoices(panelStyles(f.interaction.getStyles(), button.toolId), button.toolId)
      return choices && Object.fromEntries(Object.entries(choices).map(([key, value]) => [key, value.choices]))
    }
    const color = ['black', 'grey', 'red', 'orange', 'yellow', 'green', 'blue', 'violet'], size = ['s', 'm', 'l', 'xl']
    assert.deepEqual(await offered({ toolId: 'draw' }), { color, size })
    assert.deepEqual(await offered({ toolId: 'geo', geo: 'rectangle' }), { color, size, fill: ['none', 'solid'] })
    for (const toolId of ['highlight', 'line', 'arrow', 'note', 'text']) assert.deepEqual(await offered({ toolId }), { color, size }, toolId)
    for (const toolId of ['select', 'hand', 'eraser', 'laser', 'frame']) assert.equal(await offered({ toolId }), null, toolId)
  } finally { f.close() }
})

test('画笔拿在手里时工具条上方出颜色和尺寸，选中的是下一笔的样式', async () => {
  const f = await creationFixture()
  try {
    assert.doesNotMatch(draw(f), /st-pen/)
    await f.interaction.pressToolbarButton({ toolId: 'draw' })
    await f.interaction.setNextStyles({ color: 'red', size: 'l' })
    const markup = draw(f), checked = [...markup.matchAll(/aria-checked="true"[^>]*data-testid="([^"]*)"/g)].map(match => match[1])
    assert.match(markup, /class="st-pen" role="group" aria-label="颜色"/)
    assert.deepEqual(checked, ['style.color.red', 'style.size.l'])
    assert.equal([...markup.matchAll(/class="st-swatch st-focus"/g)].length, 8)
  } finally { f.close() }
})

test('字照认可的原型：颜色叫墨黑朱红，线的粗细叫细中粗特粗，文字和便签的叫小中大特大', async () => {
  const f = await creationFixture()
  try {
    const names = async toolId => {
      await f.interaction.pressToolbarButton(toolId === 'rectangle' ? { toolId: 'geo', geo: toolId } : { toolId })
      const markup = draw(f)
      return buttons(markup.slice(markup.indexOf('class="st-pen"'), markup.indexOf('class="st-dock"'))).map(item => item.name)
    }
    const colors = ['墨黑', '灰', '朱红', '橙', '黄', '绿', '蓝', '紫']
    assert.deepEqual(await names('rectangle'), [...colors, '细', '中', '粗', '特粗', '不填', '填实'])
    for (const toolId of ['text', 'note']) assert.deepEqual(await names(toolId), [...colors, '小', '中', '大', '特大'], toolId)
  } finally { f.close() }
})

test('左下角：小地图和缩放百分比；小地图默认收着', async () => {
  const f = await creationFixture()
  try {
    const markup = draw(f), strip = markup.slice(markup.indexOf('class="st-strip'), markup.indexOf('class="st-dock"'))
    assert.deepEqual(buttons(strip).map(item => [item.id, item.name, item.chosen]), [
      ['minimap.toggle-button', '小地图', false], ['minimap.zoom-menu-button', '缩放 — 100%', false],
    ])
    assert.match(strip, /role="group" aria-label="缩放"/)
    assert.doesNotMatch(markup, /st-map/)
  } finally { f.close() }
})

test('专注模式只留一个回来的钮', async () => {
  const f = await creationFixture()
  try {
    f.interaction.setPreferences({ focusMode: true })
    const markup = draw(f)
    assert.deepEqual(buttons(markup).map(item => item.name), ['显示工具'])
    assert.doesNotMatch(markup, /st-dock|st-strip|st-pen/)
  } finally { f.close() }
})

test('界面语言是英文时，工具条、画笔旁边和左下角没有一个中文字', async () => {
  const f = await creationFixture()
  try {
    f.interaction.setPreferences({ language: 'en' })
    await f.interaction.pressToolbarButton({ toolId: 'geo', geo: 'rectangle' })
    const markup = draw(f)
    noChinese(markup)
    assert.match(markup, /class="st-dock" role="toolbar" aria-label="Tools"/)
    assert.match(markup, /aria-label="Zoom"/)
  } finally { f.close() }
})

// 「老界面一个像素不变」：工作室的样式表里每一条都关在自己的类名里面。
test('工作室的样式只管自己：每个选择器都带 st- 的类名', async () => {
  const own = (await readdir(new URL('../ui/studio/', import.meta.url))).filter(name => name.endsWith('.css')).map(name => `../ui/studio/${name}`)
  assert.ok(own.length > 1, own.join())
  for (const path of [...own, '../src/new-editor/studio.css']) {
    const sheet = postcss.parse(await readFile(new URL(path, import.meta.url), 'utf8')), loose = []
    sheet.walkRules(rule => {
      if (rule.parent?.type === 'atrule' && rule.parent.name === 'keyframes') return
      loose.push(...rule.selectors.filter(selector => !/\.st-/.test(selector)))
    })
    assert.deepEqual(loose, [], path)
  }
})
