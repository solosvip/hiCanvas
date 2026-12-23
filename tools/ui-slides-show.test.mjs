import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createCanvasInteraction, createEditorSession, executeCanvasCommands } from '../engine/index.js'
import { SlidesShow } from '../ui/slides-show.js'
import { uiText } from '../ui/text.js'
import { createImageGallery } from './renderer-preview/image-fixtures.js'
import { memoryTransport } from './renderer-preview/transport.js'
import { drawInEnglish, noChinese } from './ui-english-render.mjs'

// #447 part 4: a slide set's show as the interface draws it first (before its pages are measured and
// drawn by the host). Where its parts stand, how they look and what pressing and the keys do are held to
// the old one's readings by the native check slides-show.
const frame = (id, x, name) => ({
  type: 'create_shape', id, shapeType: 'frame', x, y: 600, props: { w: 500, h: 200, ...name && { name } }, meta: { cowartAiSlides: true },
})
const page = (id, x) => ({
  type: 'create_shape', id, shapeType: 'image', parentId: 'shape:deck', x, y: 20, props: { w: 256, h: 144, assetId: 'asset:image-grid' },
})
async function setup() {
  const { snapshot } = executeCanvasCommands(createImageGallery().snapshot, [
    frame('shape:deck', 100, 'AI Slides'), frame('shape:empty', 900, 'Quarterly'), page('shape:one', 20), page('shape:two', 300),
  ])
  const session = await createEditorSession({ actor: 'ui-slides-show', transport: memoryTransport(snapshot) })
  const interaction = createCanvasInteraction({ session, edgeScrolling: false })
  const draw = (id, width = 1440) => renderToStaticMarkup(h(SlidesShow, { interaction, id, media: {}, width, onClose() {} }))
  return { interaction, draw, close: () => { interaction.dispose(); session.dispose() } }
}
const labels = markup => [...markup.matchAll(/aria-label="([^"]+)"/g)].map(([, label]) => label)

test('演示页：对话框；顶上关闭、名字、上一页（第一页时灰）、页数、下一页、播放；左边按顺序的页，第一页标出', async () => {
  const f = await setup()
  try {
    const shown = f.draw('shape:deck')
    assert.match(shown, /^<section role="dialog" aria-modal="true" aria-label="AI 幻灯片演示器" tabindex="-1" class="ui-show">/)
    assert.deepEqual(labels(shown), ['AI 幻灯片演示器', '关闭演示页', '翻页控制', '上一页', '下一页', '幻灯片页面预览', '跳转到第 1 页', '跳转到第 2 页'])
    assert.match(shown, /<div class="ui-show-deck">AI 幻灯片<\/div>/, '旧的英文名照旧版叫「AI 幻灯片」')
    assert.match(shown, /aria-label="上一页" disabled=""/)
    assert.doesNotMatch(shown, /aria-label="下一页" disabled/)
    assert.match(shown, /<span>1 \/ 2<\/span>/)
    assert.match(shown, /<button type="button" class="ui-show-button ui-show-play">.*播放<\/button>/)
    assert.match(shown, /class="ui-show-thumb ui-show-thumb-on" aria-label="跳转到第 1 页"/)
    assert.match(shown, /class="ui-show-thumb" aria-label="跳转到第 2 页"/)
    assert.match(shown, /<span class="ui-show-shell" style="aspect-ratio:256 \/ 144">/)
    assert.equal((shown.match(/ui-icon-unmasked/g) ?? []).length, 4, '图标照旧版画成 SVG')
    assert.match(f.draw('shape:deck', 900), /class="ui-show ui-show-narrow"/, '窄窗口')
  } finally { f.close() }
})

test('没有页的演示：0 / 0，翻页和播放都不能按，中间一句提示；不是幻灯片就不画', async () => {
  const f = await setup()
  try {
    const shown = f.draw('shape:empty')
    assert.match(shown, /<div class="ui-show-deck">Quarterly<\/div>/)
    assert.match(shown, /<span>0 \/ 0<\/span>/)
    assert.match(shown, /aria-label="上一页" disabled=""/)
    assert.match(shown, /aria-label="下一页" disabled=""/)
    assert.match(shown, /class="ui-show-button ui-show-play" disabled=""/)
    assert.match(shown, new RegExp(`<div class="ui-show-empty">${uiText.slidesShow.empty}</div>`))
    assert.match(shown, /<aside class="ui-show-list" aria-label="幻灯片页面预览"><\/aside>/)
    assert.equal(f.draw('shape:image-0'), '')
  } finally { f.close() }
})

// A rule's colours as the sheets give them, by theme: a token named -dark takes over on a dark board.
function colours(selector, properties, theme) {
  const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
  const rule = read('ui/slides-show.css').split(`\n${selector} {\n`)[1].split('\n}')[0]
  const tokens = Object.fromEntries([...read('src/styles/ui-tokens-show.css').matchAll(/(--color-[\w-]+): (#[0-9a-f]{6});/g)].map(m => [m[1], m[2]]))
  return Object.fromEntries(properties.map(property => {
    const name = rule.match(new RegExp(`^  ${property}: var\\((--color-[\\w-]+)\\);`, 'm'))[1]
    return [property, (theme === 'dark' && tokens[`${name}-dark`]) || tokens[name]]
  }))
}
const emptyCard = theme => colours('.ui-show-empty', ['color', 'background'], theme)
const luminance = hex => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255)
  .map(value => value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
  .reduce((sum, value, i) => sum + value * [0.2126, 0.7152, 0.0722][i], 0)
const contrast = ({ color, background }) => {
  const [high, low] = [luminance(color), luminance(background)].sort((a, b) => b - a)
  return (high + 0.05) / (low + 0.05)
}

test('没有页的提示卡：深色下字看得清，浅色和原来一样（#783）', () => {
  assert.ok(contrast(emptyCard('dark')) >= 4.5, `深色下对比度 ${contrast(emptyCard('dark')).toFixed(2)}`)
  assert.deepEqual(emptyCard('light'), { color: '#7b8493', background: '#ffffff' })
})

test('列表里白纸卡片上的「正在加载」，深色下和浅色一个灰，不用深色的浅灰字（#783）', () => {
  assert.deepEqual(colours('.ui-show-shell', ['background'], 'dark'), { background: '#ffffff' })
  assert.deepEqual(colours('.ui-show-shell .ui-show-page', ['color'], 'dark'), { color: '#7b8493' })
})

test('演示页的字：页数、跳转和页名按第几页说', () => {
  const text = uiText.slidesShow
  assert.deepEqual([text.counter(2, 5), text.jump(3), text.page(4), text.preview(1)], ['2 / 5', '跳转到第 3 页', '第 4 页', '第 1 页预览'])
  assert.deepEqual([text.deck(''), text.deck('AI Slides'), text.deck('路演')], ['AI 幻灯片', 'AI 幻灯片', '路演'])
})

test('界面语言是英文时，演示页的按钮和页名都是英文，没有一个中文字（#538）', async () => {
  const f = await setup()
  try {
    const shown = drawInEnglish(f.interaction, h(SlidesShow, { interaction: f.interaction, id: 'shape:deck', media: {}, width: 1440, onClose() {} }))
    noChinese(shown)
    assert.match(shown, /aria-label="AI Slides Presenter"/)
    for (const name of ['Close Presentation', 'Previous Page', 'Next Page', 'Slide Previews', 'Go to page 1']) assert.ok(labels(shown).includes(name), name)
    assert.match(shown, /<div class="ui-show-deck">AI Slides<\/div>/)
    const empty = drawInEnglish(f.interaction, h(SlidesShow, { interaction: f.interaction, id: 'shape:empty', media: {}, width: 1440, onClose() {} }))
    noChinese(empty)
    assert.match(empty, /Drag images or web page drafts into the AI slides to present them\./)
  } finally { f.close() }
})
