import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import { textEngine } from '../renderer/text-measure.js'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { getSchema } from '@tiptap/core'
import { createCanvasSnapshot } from '../model/index.js'
import { executeCanvasCommands } from '../engine/index.js'
import { textLayout } from '../renderer/geometry.js'
import { renderCanvasExport } from '../renderer/index.js'
import { TextLines } from '../renderer/text-paint.js'
import { svgLines } from '../renderer/text-svg.js'
import { moveLines } from '../renderer/text.js'
import { canvasTextExtensions } from '../renderer/text-schema.js'
import { textEditingStyle } from '../renderer/text-editing-style.js'
import { prepareNodeTextLayout } from '../server/text-layout.mjs'
import { textHighlightColors, textLinkColor } from '../renderer/text-tokens.js'
import { readFile } from 'node:fs/promises'

const mark = value => typeof value === 'string' ? { type: value } : value
const t = (text, ...marks) => ({ type: 'text', text, ...(marks.length && { marks: marks.map(mark) }) })
const p = (...content) => ({ type: 'paragraph', ...(content.length && { content }) })
const li = (...content) => ({ type: 'listItem', content })
const doc = (...content) => ({ type: 'doc', content })
const link = { type: 'link', attrs: { href: 'https://example.invalid/secret' } }
const layout = (richText, rest) => textLayout({ font: 'sans', size: 'm', scale: 1, autoSize: true, w: 200, richText, ...rest })
const page = (richText, rest) => renderToStaticMarkup(createElement(TextLines, { lines: layout(richText, rest).lines, font: 'sans', theme: 'light' }))
const svg = (richText, rest) => renderToStaticMarkup(createElement('svg', null, svgLines(layout(richText, rest).lines, 'sans', '#123456', 'light')))
const count = (markup, pattern) => (markup.match(pattern) || []).length
const tags = (markup, name) => [...markup.matchAll(new RegExp(`<${name}\\b[^>]*>`, 'g'))].map(([tag]) => tag)
const value = (tag, name) => Number(tag.match(new RegExp(`\\s${name}="([^"]*)"`))[1])
// Electron's pages until it goes: the same layout with Chromium's placement (#709).
const inChromium = run => { prepareNodeTextLayout({ engine: 'chromium' }); try { return run() } finally { prepareNodeTextLayout({ engine: 'webkit' }) } }

test('画面与导出都不产生可点击的链接，也不写出链接地址', () => {
  for (const markup of [page(doc(p(t('a', link)))), svg(doc(p(t('a', link))))]) {
    assert.doesNotMatch(markup, /<a\b|href|example\.invalid/)
    assert.ok(markup.includes(textLinkColor))
  }
})

test('画面上的格式逐层嵌套：链接、粗斜体与线条、代码、高亮由外到内', () => {
  const markup = page(doc(p(t('x', link, 'bold', 'italic', 'strike', 'underline', 'code', 'highlight')))), spans = tags(markup, 'span')
  assert.equal(spans.length, 3)
  assert.match(spans[0], new RegExp(`color:${textLinkColor}`)); assert.match(spans[0], /text-decoration-line:underline/); assert.match(spans[0], /font-weight:400/)
  assert.match(spans[1], /font-weight:700;font-style:italic/); assert.match(spans[1], /text-decoration-line:underline line-through/); assert.match(spans[1], /hiCanvas Sans/)
  assert.match(spans[2], /hiCanvas Mono/); assert.match(spans[2], /line-height:0/); assert.match(spans[2], new RegExp(`background:${textHighlightColors.light};border-radius:2px 2px 2px 2px`))
  assert.doesNotMatch(spans[2], /text-decoration/)
})

test('折行的高亮只在首尾有圆角', () => {
  const corners = [...page(doc(p(t('a highlighted part that wraps twice', 'highlight'))), { autoSize: false, w: 140 }).matchAll(/border-radius:([^;"]+)/g)].map(match => match[1])
  assert.equal(corners[0], '2px 0px 0px 2px'); assert.equal(corners.at(-1), '0px 2px 2px 0px')
  for (const value of corners.slice(1, -1)) assert.equal(value, '0px 0px 0px 0px')
})

test('普通从左到右的行由浏览器连续排字，带右到左文字的行逐组落位', () => {
  const plain = page(doc(p(t('abc '), t('def', 'bold'))))
  assert.equal(count(plain, /position:absolute/g), 1); assert.doesNotMatch(plain, /bidi-override/)
  const mixed = page(doc(p(t('abc שלום '), t('סוף', 'highlight')))), groups = tags(mixed, 'span').filter(tag => tag.includes('bidi-override'))
  // The space before the marked word is an element of its own.
  assert.deepEqual(groups.map(tag => tag.match(/direction:(\w+)/)[1]), ['ltr', 'rtl', 'rtl'])
  assert.equal(count(mixed, /data-text-highlight/g), 1); assert.equal(count(mixed, /background:/g), 1)
  // 希伯来片段不做字偶距，其余照常。
  assert.equal(count(mixed, /font-kerning:none/g), 2)
})

test('列表标记对读屏隐藏，序号用等宽数字，圆点圆圈方块各有图形', () => {
  const list = doc({ type: 'orderedList', attrs: { start: 7 }, content: [li(p(t('a')), { type: 'bulletList', content: [li(p(t('b')), { type: 'bulletList', content: [li(p(t('c')))] })] })] })
  const markup = page(list)
  assert.match(markup, /<span data-text-marker="decimal" aria-hidden="true"[^>]*tabular-nums[^>]*>7\.<\/span>/)
  assert.match(markup, /<svg data-text-marker="circle" aria-hidden="true"[^>]*><circle[^>]*fill="none" stroke="currentColor" stroke-width="1"/)
  assert.match(markup, /<svg data-text-marker="square"[^>]*><rect[^>]*fill="currentColor"/)
  const exported = svg(list)
  assert.match(exported, /data-text-marker="decimal"[^>]*tabular-nums[^>]*>7\.<\/text>/)
  assert.match(exported, /<g data-text-marker="circle"><circle[^>]*stroke="#123456"/)
  assert.match(exported, /<g data-text-marker="square"><rect[^>]*fill="#123456"/)
})

const lineBox = path => {
  const [, x, y, width, height] = /d="M([\d.]+),([\d.]+)h([\d.]+)v([\d.]+)h/.exec(path)
  return `<rect x="${x}" y="${y}" width="${width}" height="${height}"`
}
const decorated = size => {
  const richText = doc(p(t('a '), t('b', 'underline', 'strike'))), { lines: [line] } = layout(richText, { size }), markup = svg(richText, { size })
  // WebKit draws the line under itself; Chromium shows it through a window on the letters.
  const under = textEngine() === 'webkit' ? lineBox(tags(markup, 'path')[0]) : tags(markup, 'svg')[1], [strike] = tags(markup, 'rect')
  assert.ok(Number.isInteger(line.top)); assert.equal(value(under, 'x'), value(strike, 'x')); assert.equal(value(under, 'width'), value(strike, 'width'))
  return { line, under, strike, row: Math.round(line.top + line.baseline) }
}

test('导出的下划线、删除线和画面一样是整像素粗细，落在整像素行上', () => {
  // 2026-12-16 在 WebKit 26 里量得（#709）：从行顶量起的下划线、删除线顶边和粗细。
  for (const [size, under, through, thick] of [['s', 20, 13, 2], ['m', 26, 17, 2], ['l', 40, 26, 3], ['xl', 48, 32, 3]]) {
    const { line, ...lines } = decorated(size)
    assert.deepEqual([value(lines.under, 'y') - line.top, value(lines.strike, 'y') - line.top], [under, through], size)
    assert.deepEqual([value(lines.under, 'height'), value(lines.strike, 'height')], [thick, thick], size)
  }
  // 2026-11-30 在 Chromium 里量得的删除线顶边：基线上方 7、10、14、17 像素。
  inChromium(() => {
    for (const [size, pixels, strikeTop] of [['s', 18, -7], ['m', 24, -10], ['l', 36, -14], ['xl', 44, -17]]) {
      const { under, strike, row } = decorated(size)
      assert.equal(value(under, 'height'), Math.floor(pixels / 10)); assert.equal(value(strike, 'height'), Math.floor(pixels / 10))
      assert.equal(value(under, 'y'), row + Math.ceil(pixels / 20))
      assert.equal(value(strike, 'y') - row, strikeTop)
    }
  })
  // 带下划线的文字先画线、后画字。WebKit 的线是自己画的，不带装饰线；Chromium 只有开窗里的那份带。
  const lined = () => {
    const markup = svg(doc(p(t('b', 'underline')))); assert.ok(markup.indexOf('data-text-underline') < markup.lastIndexOf('<text'))
    return [count(markup, /text-decoration-line:underline/g), count(markup, /<text\b/g)]
  }
  assert.deepEqual(lined(), [0, 1])
  inChromium(() => assert.deepEqual(lined(), [1, 2]))
  assert.equal(count(svg(doc(p(t('b')))), /data-text-underline|data-text-strike|text-decoration/g), 0)
})

test('WebKit 导出的下划线在下伸笔画处断开，两边各让出一个线宽，和画面一样', () => {
  const lines = content => tags(svg(doc(p(t(content, 'underline'))), { size: 'l' }), 'path')[0].match(/M[^M]+z/g)
    .map(stretch => stretch.match(/M([\d.]+),[\d.]+h([\d.]+)/).slice(1).map(Number))
  const whole = lines('abc'), broken = lines('agb')
  assert.equal(whole.length, 1)
  assert.equal(broken.length, 2)
  const [[x, first], [after, second]] = broken, gap = after - x - first
  // 36 号字的线宽 3：断口比 g 穿过线的那段笔画两边各宽 3。
  assert.ok(gap > 12 && gap < 30, `断口 ${gap}`)
  assert.ok(first > 0 && second > 0 && after > x + first)
  // 中文由系统补字，拿不到字形，线不断开（画面上汉字下面也不断）。
  assert.equal(lines('下划线').length, 1)
})

test('导出的高亮落在画面画它的像素上，移动文字时基线、标记和高亮一起移动', () => {
  const richText = doc({ type: 'bulletList', content: [li(p(t('a '), t('b', 'highlight')))] }), { lines } = layout(richText)
  const [moved] = moveLines(lines, 10.3, 20.6)
  assert.equal(moved.left, lines[0].left + 10.3); assert.equal(moved.top, lines[0].top + 20.6)
  assert.equal(moved.markers[0].x, lines[0].markers[0].x + 10.3); assert.equal(moved.markers[0].top, lines[0].markers[0].top + 20.6)
  const markup = renderToStaticMarkup(createElement('svg', null, svgLines([moved], 'sans', '#000', 'light')))
  // WebKit's page rests on device pixels of a 2x screen, Chromium's on whole units.
  const corners = drawn => { const [path] = tags(drawn, 'path'); return path.match(/d="([^"]+)"/)[1].match(/-?\d+(?:\.\d+)?/g).map(Number) }
  assert.ok(corners(markup).every(number => Number.isInteger(number * 2)), String(corners(markup)))
  inChromium(() => assert.ok(corners(renderToStaticMarkup(createElement('svg', null, svgLines([moved], 'sans', '#000', 'light')))).every(Number.isInteger)))
  const [circle] = tags(markup, 'circle'); assert.ok(Number.isInteger(value(circle, 'cx') - value(circle, 'r')))
  assert.equal(value(tags(markup, 'text')[0], 'y'), moved.top + moved.baseline)
})

test('带行内代码的文字导出时一并内联等宽字体，没有代码的不内联', async () => {
  const load = async (mark, font = 'sans') => {
    const text = { type: 'create_shape', id: 'shape:t', shapeType: 'text', text: 'abc', props: { font } }
    const { snapshot } = executeCanvasCommands(createCanvasSnapshot(), [text])
    snapshot.store['shape:t'].props.richText = doc(p(t('a '), t('b', mark)))
    return new TextDecoder().decode((await renderCanvasExport(snapshot, { format: 'svg', readAsset: async url => ({ bytes: new Uint8Array(await readFile(url)), type: 'font/woff2' }) })).bytes)
  }
  assert.match(await load('code'), /@font-face\{font-family:"hiCanvas Mono"/)
  // The hand-drawn faces carry their own weight, as the page registers them.
  const drawn = [...(await load('bold', 'draw')).matchAll(/"hiCanvas Draw";font-weight:(\d+)/g)].map(match => match[1])
  assert.deepEqual(drawn.sort(), ['598', '608', '780', '794'])
  // And the picture names the system's Hebrew and Arabic beside them, only where that font is used.
  assert.equal((await load('bold', 'draw')).match(/"hiCanvas Draw System";[^}]*src:local\("[A-Za-z-]+"\);unicode-range:U\+/g).length, 4)
  assert.doesNotMatch(await load('bold'), /"hiCanvas Draw System"/)
  assert.doesNotMatch(await load('bold'), /hiCanvas Mono/)
})

test('编辑视图按首个有方向的字决定段落方向，记录里不补写方向', () => {
  const content = doc(p(t('שלום')), { ...p(t('abc')), attrs: { dir: 'rtl' } }, { type: 'heading', attrs: { level: 2, dir: 'sideways' }, content: [t('x')] }), before = structuredClone(content)
  const schema = getSchema(canvasTextExtensions(content)), node = schema.nodeFromJSON(content)
  const direction = child => child.type.spec.toDOM(child)[1].dir
  assert.deepEqual(node.content.content.map(direction), ['auto', 'rtl', 'auto'])
  assert.equal(node.toJSON().content[0].attrs?.dir ?? null, null)
  assert.deepEqual(content, before)
})

test('编辑样式与排版用同一组比例：标题、列表缩进、代码行高和颜色令牌', () => {
  for (const [level, factor] of [[1, 2], [2, 1.5], [3, 1.17], [4, 1], [5, 0.83], [6, 0.67]]) assert.ok(textEditingStyle.includes(`h${level} { font-size: ${factor}em; }`), `h${level}`)
  for (const indent of [3.25, 4.25, 5.25, 6.25]) assert.ok(textEditingStyle.includes(`calc(var(--canvas-text-digit) * ${indent})`), `${indent}`)
  assert.match(textEditingStyle, /code \{[^}]*font-size: inherit;[^}]*line-height: 0;/)
  assert.match(textEditingStyle, /mark \{[^}]*var\(--color-text-highlight\)/)
  assert.match(textEditingStyle, / a \{ color: var\(--color-text-link\); text-decoration: underline; \}/)
  // WebKit sets a list's bullet on the side its first line begins: a Hebrew one stood at the far
  // right while it was edited, and at the left on the board. Now that line is an empty one (#709).
  assert.match(textEditingStyle, / li::before \{ content: '\\a0'; display: block; height: var\(--spacing-none\); pointer-events: none; \}/)
})
