import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { FillFill, FillPattern } from '../renderer/icons.js'
import { Icon, UiRoot } from '../ui/kit/index.js'
import { focusStylePanel, StylePanel } from '../ui/style-panel.js'
import { alignRow, panelStyles } from '../ui/style-panel-model.js'
import { styleIcons } from '../ui/style-icons.js'
import { creationFixture } from './creation-test-fixture.mjs'

// #441: the rules the old style panel was read to follow on 2026-12-05; the native check
// style-panel holds the new one to the old readings, places, looks, keys and focus included.
const geo = (name, x, y, props = {}) => ({ type: 'create_shape', id: `shape:${name}`, shapeType: 'geo', x, y, props: { w: 160, h: 110, ...props } })
const doc = text => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })
const shapes = [geo('a', 100, 100), geo('b', 400, 100, { color: 'blue', fill: 'solid' }), geo('c', 250, 400, { geo: 'ellipse' }),
  { type: 'create_shape', id: 'shape:t', shapeType: 'text', x: 700, y: 100, props: { richText: doc('Alpha') } }]
const nothing = () => {}
const draw = (f, theme = 'light') => renderToStaticMarkup(h(UiRoot, { theme }, h(StylePanel, { interaction: f.interaction, theme, onError: nothing })))
const buttons = markup => [...markup.matchAll(/<button[^>]*>/g)].map(([tag]) => tag)
const ids = markup => buttons(markup).map(tag => tag.match(/data-testid="([^"]+)"/)?.[1])
const on = markup => buttons(markup).filter(tag => tag.includes('aria-checked="true"')).map(tag => tag.match(/data-testid="([^"]+)"/)[1])
// Where the slider is, by how far its filled range ends from the right (the thumb finds its place
// only once on a page); none when it shows no value.
const opacity = markup => {
  const right = markup.match(/class="ui-slider-range"[^>]*style="[^"]*right:(\d+)%/)?.[1]
  return right == null ? null : String(100 - right)
}
const mask = icon => renderToStaticMarkup(h(Icon, { icon })).match(/--ui-icon-mask:([^;"]+)/)[1]
const colors = ['black', 'grey', 'light-violet', 'violet', 'blue', 'light-blue', 'yellow', 'orange', 'green', 'light-green', 'light-red', 'red']

test('拿着画笔：十二个色块、不透明度、填充（三个加「更多填充」）、线型、尺寸，正在用的标成选中', async () => {
  const f = await creationFixture({ commands: shapes })
  try {
    f.interaction.setTool('draw')
    const panel = draw(f)
    assert.match(panel, /data-testid="style.panel"/)
    assert.deepEqual(ids(panel), [...colors.map(c => `style.color.${c}`), 'style.fill.none', 'style.fill.semi', 'style.fill.solid', 'style.fill-extra',
      ...['draw', 'dashed', 'dotted', 'solid'].map(d => `style.dash.${d}`), ...['s', 'm', 'l', 'xl'].map(s => `style.size.${s}`)])
    assert.deepEqual(on(panel), ['style.color.black', 'style.fill.none', 'style.dash.draw', 'style.size.m'])
    assert.equal(opacity(panel), '100', '不透明度 100% 在滑块最右')
    assert.equal([...panel.matchAll(/role="toolbar"/g)].length, 4, '色块、填充、线型、尺寸各是一站 Tab')
    assert.match(panel, /aria-label="颜色 — 蓝色"/)
  } finally { f.close() }
})

test('荧光笔：颜色、不透明度、尺寸；画框：不透明度；选择、手形、橡皮、激光笔、标注、AI 工具不显示', async () => {
  const f = await creationFixture({ commands: shapes })
  try {
    f.interaction.setTool('highlight')
    assert.deepEqual(ids(draw(f)), [...colors.map(c => `style.color.${c}`), ...['s', 'm', 'l', 'xl'].map(s => `style.size.${s}`)])
    f.interaction.setTool('frame')
    assert.deepEqual(ids(draw(f)), [])
    assert.equal(opacity(draw(f)), '100')
    for (const tool of ['select', 'hand', 'eraser', 'laser', 'annotation', 'ai-image', 'ai-draft', 'ai-film', 'ai-slides']) {
      f.interaction.setTool(tool)
      assert.equal(f.interaction.state.get().toolId, tool)
      assert.equal(draw(f), '<div class="ui-root" data-canvas-theme="light"></div>', `${tool} 不显示面板`)
    }
  } finally { f.close() }
})

test('选中东西时面板跟着它：一个矩形显示它的颜色和填充；两个颜色不同的，颜色一个都不标', async () => {
  const f = await creationFixture({ commands: shapes })
  try {
    await f.click(450, 150)
    const one = draw(f)
    assert.ok(on(one).includes('style.color.blue') && on(one).includes('style.fill.solid'), on(one).join())
    await f.click(150, 150, { shiftKey: true })
    const two = draw(f)
    assert.ok(!on(two).some(id => id.startsWith('style.color.')), '颜色不一样，不假装成其中一个')
    assert.ok(on(two).includes('style.dash.solid') && on(two).includes('style.size.m'), '一样的照常标')
  } finally { f.close() }
})

test('色块用这个颜色的笔画色，浅色深色各一套；「更多填充」显示正在用的那种，否则显示第一种', async () => {
  const f = await creationFixture({ commands: shapes })
  try {
    f.interaction.setTool('draw')
    const blue = theme => buttons(draw(f, theme)).find(tag => tag.includes('"style.color.blue"')).match(/style="color:([^"]+)"/)[1]
    assert.equal(blue('light'), '#4465e9')
    assert.equal(blue('dark'), '#4f72fc')
    const extra = () => draw(f).match(/data-testid="style.fill-extra"[^>]*>(.*?)<\/button>/)[1]
    assert.ok(extra().includes(mask(FillPattern)), '无填充时显示斜线')
    await f.interaction.setStyles({ fill: 'fill' })
    assert.ok(extra().includes(mask(FillFill)), '用着实色时显示实色')
    assert.deepEqual(on(draw(f)).filter(id => id.startsWith('style.fill')), [], '更多里的填充，一排里的三个都不标，和旧版一样')
  } finally { f.close() }
})

test('不透明度滑块：五档摆在 0 到 100 上，改了以后跟着动；选中的不透明度不一样时不放滑钮', async () => {
  const f = await creationFixture({ commands: shapes })
  try {
    f.interaction.setTool('draw')
    await f.interaction.setStyles({ opacity: 0.25 })
    assert.equal(opacity(draw(f)), '25')
    f.interaction.setTool('select')
    await f.click(150, 150)
    await f.interaction.setStyles({ opacity: 0.5 })
    assert.equal(opacity(draw(f)), '50')
    await f.click(450, 150, { shiftKey: true })
    assert.equal(opacity(draw(f)), null)
  } finally { f.close() }
})

test('面板内容的规则：选中时列出所选支持的样式，否则列手里工具的；AI 工具留给画框尺寸', () => {
  const style = (state, value) => ({ choices: [1, 2], state, ...(value !== undefined && { value }) })
  const styles = { source: 'selection', toolKeys: [], styles: { color: style('shared', 'red'), fill: style('unsupported'), size: style('mixed') } }
  assert.deepEqual(panelStyles(styles, 'select'), { color: { choices: [1, 2], value: 'red' }, size: { choices: [1, 2], value: null } })
  const next = { source: 'next', toolKeys: ['opacity'], styles: { opacity: style('shared', 1) } }
  assert.deepEqual(panelStyles(next, 'frame'), { opacity: { choices: [1, 2], value: 1 } })
  assert.deepEqual(panelStyles(next, 'ai-image'), {})
})

const fonts = ['draw', 'sans', 'serif', 'mono'].map(font => `style.font.${font}`)
const aligns = ['start', 'middle', 'end'].map(align => `style.align.${align}`)
const tag = (markup, id) => buttons(markup).find(button => button.includes(`"${id}"`))

test('文字工具：尺寸一段，字体和对齐一段；上下对齐的按钮在、但变灰，和旧版一样', async () => {
  const f = await creationFixture({ commands: shapes })
  try {
    f.interaction.setTool('text')
    const panel = draw(f)
    assert.deepEqual(ids(panel), [...colors.map(c => `style.color.${c}`), ...['s', 'm', 'l', 'xl'].map(s => `style.size.${s}`), ...fonts, ...aligns,
      'vertical-align'])
    assert.deepEqual(on(panel), ['style.color.black', 'style.size.m', 'style.font.draw', 'style.align.start'])
    assert.match(tag(panel, 'vertical-align'), /disabled=""/)
    assert.equal([...panel.matchAll(/class="ui-style-section"/g)].length, 3)
  } finally { f.close() }
})

test('字体按钮写「Aa」，用画板上这种字体；便签和形状的上下对齐是能打开的按钮，名字带着正在用的', async () => {
  const f = await creationFixture({ commands: shapes })
  try {
    f.interaction.setTool('note')
    const panel = draw(f)
    for (const font of ['draw', 'sans', 'serif', 'mono']) {
      const face = panel.match(new RegExp(`data-testid="style.font.${font}"[^>]*>(.*?)</button>`))[1]
      assert.match(face, new RegExp(`hiCanvas ${font}.*>Aa<`, 'i'))
    }
    assert.deepEqual(on(panel).filter(id => id.startsWith('style.align')), ['style.align.middle'])
    assert.match(tag(panel, 'style.verticalAlign'), /aria-label="上下对齐 — 居中"/)
    assert.doesNotMatch(tag(panel, 'style.verticalAlign'), /disabled/)
  } finally { f.close() }
})

test('选中文字和矩形：对齐一排管两样，选了一次改两种，一次撤销；上下对齐只管矩形', async () => {
  const f = await creationFixture({ commands: shapes })
  try {
    await f.click(720, 115)
    await f.click(150, 150, { shiftKey: true })
    const row = alignRow(panelStyles(f.interaction.getStyles(), 'select'))
    assert.equal(row.value, null, '文字靠左、矩形居中，不一样就都不标')
    assert.deepEqual(row.patch('end'), { textAlign: 'end', align: 'end' })
    await f.interaction.setStyles(row.patch('end'))
    const props = id => f.current().store[id].props
    assert.deepEqual([props('shape:t').textAlign, props('shape:a').align], ['end', 'end'])
    assert.match(tag(draw(f), 'style.verticalAlign'), /aria-label="上下对齐 — 居中"/)
    assert.equal(alignRow(panelStyles(f.interaction.getStyles(), 'select')).value, 'end')
    await f.interaction.undo()
    assert.deepEqual([props('shape:t').textAlign, props('shape:a').align], ['start', 'middle'])
  } finally { f.close() }
})

test('对齐一排的规则：没有对齐的不出这一排；只有一种时就是它', () => {
  const style = value => ({ choices: ['start', 'middle', 'end'], value })
  assert.equal(alignRow({ color: style('black') }), null)
  assert.deepEqual(alignRow({ align: style('middle') }).patch('start'), { align: 'start' })
  assert.equal(alignRow({ textAlign: style('end') }).value, 'end')
  assert.equal(alignRow({ textAlign: style('end'), align: style(null) }).value, null)
})

const label = (markup, id) => tag(markup, id)?.match(/aria-label="([^"]+)"/)?.[1]
const shownIcon = (markup, id) => markup.match(new RegExp(`data-testid="${id}"[^>]*>.*?--ui-icon-mask:([^;"]+)`))?.[1]

test('最后一段照旧版：矩形是「形状」一个整宽按钮，箭头是路径和起点终点两个小按钮（起点镜像），线是线形', async () => {
  const f = await creationFixture({ commands: shapes })
  try {
    f.interaction.setTool('geo')
    const rect = draw(f)
    assert.deepEqual(ids(rect).slice(-1), ['style.geo'])
    assert.equal(label(rect, 'style.geo'), '形状 — 矩形')
    assert.match(rect, /data-testid="style.geo"[^>]*>[^<]*<span class="ui-button-label ui-style-words">形状<\/span>/)
    assert.equal(shownIcon(rect, 'style.geo'), mask(styleIcons.geo.rectangle))
    assert.equal([...rect.matchAll(/class="ui-style-section"/g)].length, 4)
    f.interaction.setTool('arrow')
    const arrow = draw(f)
    assert.deepEqual(ids(arrow).slice(-3), ['style.arrow-kind', 'style.arrowheadStart', 'style.arrowheadEnd'])
    assert.deepEqual(['style.arrow-kind', 'style.arrowheadStart', 'style.arrowheadEnd'].map(id => label(arrow, id)),
      ['路径 — 弧线', '起点 — 无', '终点 — 箭头'])
    assert.match(tag(arrow, 'style.arrowheadStart'), /ui-style-flip/, '起点的图标朝回指')
    assert.doesNotMatch(tag(arrow, 'style.arrowheadEnd'), /ui-style-flip/)
    assert.match(arrow, /<div class="ui-style-heads"><span class="ui-button-label ui-style-words">箭头<\/span>/)
    f.interaction.setTool('line')
    const line = draw(f)
    assert.deepEqual(ids(line).slice(-1), ['style.spline'])
    assert.equal(label(line, 'style.spline'), '线形 — 折线')
  } finally { f.close() }
})

test('最后一段每个选项都有名字和图标：挨个选上，按钮的名字和图标跟着变，一次一步撤销', async () => {
  const f = await creationFixture({ commands: shapes })
  try {
    for (const [tool, keys] of [['geo', ['geo']], ['arrow', ['arrowKind', 'arrowheadStart', 'arrowheadEnd']], ['line', ['spline']]]) {
      f.interaction.setTool(tool)
      for (const key of keys) {
        const id = `style.${key === 'arrowKind' ? 'arrow-kind' : key}`
        for (const choice of f.interaction.getStyles().styles[key].choices) {
          await f.interaction.setStyles({ [key]: choice })
          const panel = draw(f)
          assert.match(label(panel, id), /^\S+ — \S+$/, `${key} ${choice} 有名字`)
          assert.doesNotMatch(label(panel, id), /undefined/)
          assert.equal(shownIcon(panel, id), mask(styleIcons[key][choice]), `${key} ${choice} 的图标`)
        }
      }
    }
    f.interaction.setTool('select')
    await f.click(150, 150)
    await f.interaction.setStyles({ geo: 'star' })
    assert.equal(f.current().store['shape:a'].props.geo, 'star')
    assert.equal(label(draw(f), 'style.geo'), '形状 — 星形')
    await f.interaction.undo()
    assert.equal(f.current().store['shape:a'].props.geo, 'rectangle')
  } finally { f.close() }
})

test('形状照旧版排：普通的、多角的、斜的、箭头、其余；选中的形状不一样时按钮显示第一种、一个都不标', async () => {
  const f = await creationFixture({ commands: shapes })
  try {
    f.interaction.setTool('geo')
    assert.deepEqual(panelStyles(f.interaction.getStyles(), 'geo').geo.choices, ['rectangle', 'ellipse', 'triangle', 'diamond', 'star', 'pentagon',
      'hexagon', 'octagon', 'rhombus', 'rhombus-2', 'oval', 'trapezoid', 'arrow-left', 'arrow-up', 'arrow-down', 'arrow-right', 'cloud', 'x-box',
      'check-box', 'heart'])
    assert.deepEqual(panelStyles({ source: 'next', toolKeys: ['geo'], styles: { geo: { choices: ['new', 'star', 'rectangle'], value: 'star' } } }).geo,
      { choices: ['rectangle', 'star', 'new'], value: 'star' }, '认不得的排在最后')
    await f.click(150, 150)
    await f.click(300, 450, { shiftKey: true })
    const panel = draw(f)
    assert.equal(panelStyles(f.interaction.getStyles(), 'select').geo.value, null)
    assert.equal(label(panel, 'style.geo'), '形状 — 矩形')
  } finally { f.close() }
})

test('增强辅助功能模式（H25）：前三段每一排上面有名字（我们自己的字），最后一段没有；关掉就没有', async () => {
  const f = await creationFixture({ commands: shapes })
  try {
    f.interaction.setTool('geo')
    const headings = markup => [...markup.matchAll(/<h3 class="ui-style-heading">([^<]+)<\/h3>/g)].map(([, words]) => words)
    assert.deepEqual(headings(draw(f)), [])
    assert.doesNotMatch(draw(f), /data-enhanced/)
    f.interaction.setPreferences({ enhancedAccessibility: true })
    const panel = draw(f)
    assert.deepEqual(headings(panel), ['颜色', '不透明度', '填充', '线型', '尺寸', '字体', '对齐'])
    assert.match(panel, /data-testid="style.panel"[^>]*data-enhanced="true"/)
    // Each name right above its row, the shape's wide button with none.
    assert.match(panel, /<h3 class="ui-style-heading">颜色<\/h3><div[^>]*aria-label="颜色"/)
    assert.match(panel, /<h3 class="ui-style-heading">对齐<\/h3><div[^>]*aria-label="对齐"/)
    assert.match(panel, /<\/h3><div[^>]*aria-label="对齐"[\s\S]*data-testid="style.geo"/)
    f.interaction.setTool('draw')
    assert.deepEqual(headings(draw(f)), ['颜色', '不透明度', '填充', '线型', '尺寸'])
    f.interaction.setPreferences({ enhancedAccessibility: false })
    assert.deepEqual(headings(draw(f)), [])
  } finally { f.close() }
})

// I05: ⌘Enter asks for the style panel; the interface gives the focus to its first control (the
// first colour while there are colours, as the rows above list them). A page checks the rest.
test('⌘Enter 转到样式面板（I05）：焦点给面板里第一个能用的按钮或滑块，不滚页面；没有面板时不给', () => {
  const focused = [], asked = []
  const panel = { querySelector: selector => { asked.push(selector); return { focus: options => focused.push(options) } } }
  assert.equal(focusStylePanel({ querySelector: selector => selector === '.ui-style-panel' ? panel : null }), true)
  assert.deepEqual(focused, [{ preventScroll: true }])
  assert.match(asked[0], /button:not\(:disabled\)/); assert.match(asked[0], /\[role="slider"\]/)
  assert.equal(focusStylePanel({ querySelector: () => null }), false)
})
