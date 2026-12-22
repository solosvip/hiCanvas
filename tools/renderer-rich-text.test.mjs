import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { getShapeTextLayout, layoutText, measureText, textLayout } from '../renderer/geometry.js'
import { geoLabelLayout } from '../renderer/geo-label.js'
import { fontMetrics, lineBaseline } from '../renderer/text-measure.js'
import { stackedHeight } from '../renderer/text.js'
import { prepareNodeTextLayout } from '../server/text-layout.mjs'
import { lineHighlights, linePieces } from '../renderer/text-pieces.js'
import { richTextRuns } from '../renderer/text-runs.js'
import { richCases, richTextCorpus } from './renderer-preview/rich-text-corpus.js'

const mark = value => typeof value === 'string' ? { type: value } : value
const t = (text, ...marks) => ({ type: 'text', text, ...(marks.length && { marks: marks.map(mark) }) })
const p = (...content) => ({ type: 'paragraph', ...(content.length && { content }) })
const h = (level, ...content) => ({ type: 'heading', attrs: { level }, content })
const li = (...content) => ({ type: 'listItem', content })
const ul = (...content) => ({ type: 'bulletList', content })
const ol = (start, ...content) => ({ type: 'orderedList', attrs: { start }, content })
const doc = (...content) => ({ type: 'doc', content })
const link = { type: 'link', attrs: { href: 'https://example.invalid/a' } }
const items = count => Array.from({ length: count }, (_, i) => li(p(t(`item ${i + 1}`))))
const layout = (richText, rest) => textLayout({ font: 'sans', size: 'm', scale: 1, autoSize: true, w: 200, richText, ...rest })
const markers = (richText, rest) => layout(richText, rest).lines.flatMap(line => line.markers || [])
const near = (actual, expected, limit = 1e-9) => assert.ok(Math.abs(actual - expected) <= limit, `${actual} 应接近 ${expected}`)
// Electron's pages until it goes: the same layout with Chromium's placement (#709).
const inChromium = run => { prepareNodeTextLayout({ engine: 'chromium' }); try { return run() } finally { prepareNodeTextLayout({ engine: 'webkit' }) } }

test('七种行内格式各自成段，只在外观变化处分段，普通文字不带多余字段', () => {
  const { runs } = richTextRuns(doc(p(t('a'), t('b', 'bold'), t('c', 'italic'), t('d', 'code'), t('e', 'highlight'), t('f', 'strike'), t('g', 'underline'), t('h', link), t('i', 'bold', 'italic', 'code'))))
  assert.deepEqual(runs[0], { text: 'a', start: 0, end: 1, weight: 400, style: 'normal' })
  assert.deepEqual(runs.map(({ text, start, end, ...format }) => format), [
    { weight: 400, style: 'normal' }, { weight: 700, style: 'normal' }, { weight: 400, style: 'italic' },
    { weight: 400, style: 'normal', code: true }, { weight: 400, style: 'normal', highlight: true }, { weight: 400, style: 'normal', strike: true },
    { weight: 400, style: 'normal', underline: true }, { weight: 400, style: 'normal', link: 'https://example.invalid/a' }, { weight: 700, style: 'italic', code: true },
  ])
  assert.equal(richTextRuns(doc(p(t('a'), t('b')))).runs.length, 1)
})

test('行内代码用等宽字体测宽；WebKit 的字偶距停在换格式处，Chromium 的只在换字体处停', () => {
  assert.equal(layout(doc(p(t('abc', 'code')))).w, measureText('abc', { font: 'mono', size: 24 }).width)
  near(layout(doc(p(t('a'), t('b', 'code')))).w, measureText('a', { font: 'sans', size: 24 }).width + measureText('b', { font: 'mono', size: 24 }).width)
  const plain = () => layout(doc(p(t('AVATo')))).w, parts = ['A', 'VA', 'To'].map(text => measureText(text, { font: 'sans', size: 24 }).width)
  const apart = parts.reduce((sum, width) => sum + width, 0)
  assert.ok(apart > plain() + 2, 'A 和 V 相邻时会收紧')
  for (const format of ['highlight', 'strike', 'underline', link]) {
    near(layout(doc(p(t('A'), t('VA', format), t('To')))).w, apart)
    inChromium(() => assert.equal(layout(doc(p(t('A'), t('VA', format), t('To')))).w, plain()))
  }
  assert.notEqual(layout(doc(p(t('A'), t('VA', 'bold'), t('To')))).w, plain())
})

test('六级标题固定字号比例与粗体，行高不变', () => {
  for (const [level, factor] of [2, 1.5, 1.17, 1, 0.83, 0.67].entries()) {
    const [line] = layout(doc(h(level + 1, t('AV')))).lines
    assert.equal(line.size, 24 * factor); assert.equal(line.weight, 700); assert.equal(line.runs[0].weight, 700)
    assert.equal(line.height, Math.floor(24 * factor * 1.35 * 64) / 64)
    assert.equal(line.width, measureText('AV', { font: 'sans', size: 24 * factor, weight: 700 }).width)
  }
})

test('标题上下间距固定 5 和 10，相邻时取较大者，首尾也计入高度', () => {
  const tops = richText => layout(richText).lines.map(line => line.top)
  assert.equal(tops(doc(h(1, t('A'))))[0], 5)
  near(layout(doc(h(1, t('A')))).h, 48 * 1.35 + 15)
  const [first, second, third] = layout(doc(h(1, t('A')), h(2, t('B')), p(t('C')))).lines
  assert.equal(second.top, first.top + first.height + 10)
  assert.equal(third.top, second.top + second.height + 10)
  const [before, after] = layout(doc(p(t('A')), h(1, t('B')))).lines
  assert.equal(after.top, before.top + before.height + 5)
  // 图形标签的间距随缩放，字号较小的标题不缩小间距。
  const label = scale => geoLabelLayout({ font: 'sans', size: 'm', scale, w: 400, h: 400, growY: 0, align: 'middle', verticalAlign: 'middle', richText: doc(h(6, t('A'))) })
  near(label(2).h - label(2).lines[0].height, 30); near(label(1).h - label(1).lines[0].height, 15)
})

test('普通文字的高度仍是行数乘字号乘 1.35，行从 1/64 像素处开始', () => {
  for (const count of [1, 2, 7, 99]) {
    const result = layout(doc(...Array.from({ length: count }, () => p(t('a')))))
    assert.equal(result.h, count * 24 * 1.35)
    assert.deepEqual(result.lines.map(line => line.top), Array.from({ length: count }, (_, i) => i * 32.390625))
  }
})

test('列表缩进由字体和条目数决定，逐层累加', () => {
  for (const [font, digit] of [['draw', 0.68], ['sans', 0.6], ['serif', 0.6], ['mono', 0.6]]) {
    const indent = richText => layout(richText, { font }).lines[0].indent
    near(indent(doc(ul(li(p(t('a')))))), 3.25 * digit * 24)
    near(indent(doc(ul(...items(12)))), 3.25 * digit * 24)
    near(indent(doc(ol(1, ...items(9)))), 3.25 * digit * 24)
    near(indent(doc(ol(1, ...items(10)))), 4.25 * digit * 24)
    near(indent(doc(ol(1, ...items(100)))), 5.25 * digit * 24)
    // 起始序号不影响缩进。
    near(indent(doc(ol(98, ...items(3)))), 3.25 * digit * 24)
  }
  // 旧版实测：手写字体 24 号的无序列表缩进 53.04。
  near(layout(doc(ul(li(p(t('a'))))), { font: 'draw' }).lines[0].indent, 53.04)
  const nested = layout(doc(ul(li(p(t('a')), ul(li(p(t('b')))))))).lines
  near(nested[1].indent, nested[0].indent * 2)
})

test('圆点、圆圈、方块按层级轮换，序号沿用起始值，只标在条目首行', () => {
  const deep = doc(ul(li(p(t('1')), ul(li(p(t('2')), ul(li(p(t('3')), ul(li(p(t('4')))))))))))
  assert.deepEqual(markers(deep).map(item => item.kind), ['disc', 'circle', 'square', 'square'])
  assert.deepEqual(markers(doc(ol(98, ...items(4)))).map(item => item.text), ['98.', '99.', '100.', '101.'])
  assert.deepEqual(markers(doc(ol(-1, ...items(3)))).map(item => item.text), ['-1.', '0.', '1.'])
  assert.deepEqual(markers(doc(ol(undefined, ...items(1)))).map(item => item.text), ['1.'])
  assert.deepEqual(markers(doc(ol(1, li(p(t('a')), ul(li(p(t('b')), ol(1, li(p(t('c')))))))))).map(item => item.kind), ['decimal', 'circle', 'decimal'])
  const lines = layout(doc(ul(li(p(t('a')), p(t('second'))), li(p(t('wraps several times over'))))), { autoSize: false, w: 160 }).lines
  assert.deepEqual(lines.map(line => line.markers?.length || 0), [1, 0, ...lines.slice(2).map((_, i) => i ? 0 : 1)])
  // 空条目仍有标记；条目开头就是子列表时两个标记同在一行。
  assert.equal(markers(doc(ul(li(p()), li(p(t('x')))))).length, 2)
  assert.deepEqual(layout(doc(ul(li(ul(li(p(t('x')))))))).lines[0].markers.map(item => item.kind), ['disc', 'circle'])
})

test('序号用等宽数字并紧靠缩进左侧，圆点按列表字体的上升部定位', () => {
  const one = markers(doc(ol(1, ...items(1))), { font: 'draw' })[0], eight = markers(doc(ol(8, ...items(1))), { font: 'draw' })[0]
  assert.equal(one.width, eight.width)
  assert.equal(one.width, measureText('1. ', { font: 'draw', size: 24, tabular: true }).width)
  assert.notEqual(measureText('1', { font: 'draw', size: 24 }).width, measureText('8', { font: 'draw', size: 24 }).width)
  const line = layout(doc(ol(1, ...items(1)))).lines[0], [number] = line.markers
  near(number.x + number.width, line.indent); assert.equal(number.top + number.baseline, line.top + line.baseline)
  const bullet = () => {
    const item = layout(doc(ul(li(p(t('a')))))).lines[0]
    return { item, dot: item.markers[0], ascent: fontMetrics({ font: 'sans', size: 24 }).ascent }
  }
  // WebKit 26，2026-12-16 量得（#709）：圆点边长 (⅔ 上升部 + 1) / 2，上边在基线上方半个上升部，左边离文字 23 像素。
  const webkit = bullet()
  near(webkit.dot.x, webkit.item.indent - 23)
  near(webkit.dot.side, 8.7, 1e-9)
  near(webkit.dot.top, webkit.item.top + webkit.item.baseline - 12.3, 1e-9)
  const chromium = inChromium(bullet), third = Math.floor(chromium.ascent * 2 / 3)
  near(chromium.dot.x, chromium.item.indent - third - 7); assert.equal(chromium.dot.side, Math.floor((third + 1) / 2))
  assert.equal(chromium.dot.top, chromium.item.top + chromium.item.baseline - chromium.ascent + Math.floor(3 * (chromium.ascent - third) / 2))
  // 加粗标题条目的标记仍用列表自己的字体和字号。
  assert.equal(markers(doc(ul(li(h(1, t('A'))))))[0].side, webkit.dot.side)
})

test('换行宽度扣除缩进，折到下一行的条目文字与首行对齐', () => {
  const lines = layout(doc(ul(li(p(t('An item long enough to wrap into several lines'))))), { autoSize: false, w: 200 }).lines
  assert.ok(lines.length > 2)
  for (const line of lines) { near(line.left, lines[0].indent); assert.ok(line.alignWidth <= 200 - line.indent) }
})

test('代码、标题和高亮照常换行，内容不丢不重', () => {
  for (const richText of [doc(p(t('some inline code that wraps', 'code'))), doc(h(2, t('A heading long enough to wrap'))), doc(p(t('a highlighted part that wraps twice', 'highlight')))]) {
    const result = layout(richText, { autoSize: false, w: 140 }), { text } = richTextRuns(richText)
    assert.ok(result.lines.length > 1)
    assert.equal(result.lines.map(line => line.text).join(''), text)
    assert.equal(result.lines.flatMap(line => line.runs.map(run => run.text)).join(''), text)
  }
})

test('文字对象的列表不随对齐移动，图形标签整块收窄后再对齐', () => {
  const list = doc(ul(li(p(t('one'))), li(p(t('three')))))
  for (const textAlign of ['start', 'middle', 'end']) near(layout(list, { autoSize: false, w: 300, textAlign }).lines[0].left, 3.25 * 0.6 * 24)
  const label = align => geoLabelLayout({ font: 'sans', size: 'm', scale: 1, w: 400, h: 200, growY: 0, align, verticalAlign: 'middle', richText: list })
  const widest = Math.max(...label('start').lines.map(line => line.indent + line.alignWidth))
  for (const align of ['start', 'middle', 'end']) {
    const result = label(align), start = { start: 16, middle: (400 - widest) / 2, end: 384 - widest }[align]
    // WebKit's page rounds widths to 64ths before centring.
    near(result.x, start, align === 'start' ? 1e-9 : 1 / 32); near(result.w, widest, 1 / 32)
    for (const line of result.lines) near(line.left, line.indent)
  }
  // 有任何一行折行时标签占满可用宽度，列表贴左内边距。
  const wrapped = geoLabelLayout({ font: 'sans', size: 'm', scale: 1, w: 160, h: 200, growY: 0, align: 'end', verticalAlign: 'middle', richText: doc(ul(li(p(t('long enough to wrap over lines'))))) })
  near(wrapped.x, 16)
})

test('收窄的标签里，短段落按标签对齐方式落位，右到左段落靠右', () => {
  const richText = doc(p(t('a much longer line')), p(t('b')), p(t('שלום')))
  const place = align => geoLabelLayout({ font: 'sans', size: 'm', scale: 1, w: 400, h: 200, growY: 0, align, verticalAlign: 'middle', richText })
  const start = place('start'), [long, short, hebrew] = start.lines
  near(long.left, 0); near(short.left, 0); near(hebrew.left, start.w - hebrew.alignWidth)
  const end = place('end'); near(end.lines[1].left, end.w - end.lines[1].alignWidth); near(end.lines[2].left, 0)
  const middle = place('middle'); for (const line of middle.lines) near(line.left, (middle.w - line.alignWidth) / 2, 1 / 32)
})

test('WebKit 里居中标签的每一行从 64 分之一点起，和画面上的行一样；Chromium 按精确值居中', () => {
  const label = () => geoLabelLayout({ font: 'sans', size: 'l', scale: 1, w: 360, h: 320, growY: 0, align: 'middle', verticalAlign: 'middle',
    richText: doc(p(t('Under Strike Code')), p(t('Link next minimum'))) })
  const starts = () => { const { x, lines } = label(); return lines.map(line => x + line.left) }
  for (const start of starts()) assert.ok(Number.isInteger(start * 64), String(start))
  inChromium(() => { const exact = label().lines.map(line => (360 - line.alignWidth) / 2); starts().forEach((start, i) => near(start, exact[i])) })
})

test('便签、图形、连线与文字对象共用同一套断行和格式', () => {
  const richText = doc(h(2, t('Title')), ul(li(p(t('one', 'bold')))), p(t('end', 'code')))
  const expected = layout(richText).lines.map(line => line.text)
  for (const [type, rest] of [['geo', { w: 260, h: 160 }], ['note', {}], ['arrow', { kind: 'arc', start: { x: 0, y: 0 }, end: { x: 500, y: 0 }, bend: 0, labelPosition: 0.5 }]]) {
    const { lines } = getShapeTextLayout({ type, props: { richText, font: 'sans', size: 'm', scale: 1, growY: 0, align: 'middle', verticalAlign: 'middle', ...rest } })
    assert.deepEqual(lines.map(line => line.text), expected, type)
    assert.deepEqual(lines.map(line => line.weight), [700, 400, 400], type)
    assert.equal(lines[1].markers[0].kind, 'disc', type)
    assert.equal(lines[2].runs[0].code, true, type)
  }
})

test('没有排版的节点和格式明确报告，文字按普通段落显示，记录不被改写', () => {
  const source = doc({ type: 'blockquote', content: [p(t('quote'))] }, { type: 'codeBlock', content: [t('x\ny')] }, { type: 'horizontalRule' }, p(t('sup', 'superscript')), { ...p(t('c')), attrs: { textAlign: 'center' } })
  const before = structuredClone(source), result = layout(source)
  assert.deepEqual(result.lines.map(line => line.text), ['quote', 'x', 'y', '', 'sup', 'c'])
  assert.deepEqual([...result.unsupported].sort(), ['blockquote', 'codeBlock', 'horizontalRule', 'paragraphAlignment', 'superscript'])
  assert.deepEqual(source, before)
  assert.deepEqual(layout(doc(h(1, t('a', 'bold', 'code', 'highlight', link)), ul(li(p(t('b')))), ol(1, li(p(t('c')))))).unsupported, [])
})

test('残缺的富文本不崩溃：空文档、空段落、越界标题和缺内容的列表', () => {
  for (const source of [undefined, null, {}, doc(), doc(p()), doc(ul()), doc(ul(li())), doc(ol(1))]) assert.ok(layout(source).lines.length <= 1 || layout(source).lines.every(line => line.text === ''))
  assert.equal(layout(doc(h(9, t('a')))).lines[0].size, 24 * 0.67)
  assert.equal(layout(doc(h(0, t('a')))).lines[0].size, 48)
  assert.equal(layout(doc({ type: 'heading', content: [t('a')] })).lines[0].size, 48)
  assert.equal(richTextRuns(doc(p(t('a', { type: 'link' })))).runs[0].link, undefined)
})

test('前缀在整段文字的上下文里测量，制表位取段落字体的空格', () => {
  const text = 'AVAT'
  assert.equal(measureText(text, { font: 'sans', size: 48, end: 4 }).width, measureText(text, { font: 'sans', size: 48 }).width)
  assert.equal(measureText(text, { font: 'sans', size: 48, end: 0 }).width, 0)
  // 字偶距属于前一个字，截到它为止仍然计入。
  assert.ok(measureText(text, { font: 'sans', size: 48, end: 1 }).width < measureText('A', { font: 'sans', size: 48 }).width)
  assert.equal(measureText('中文ab', { font: 'sans', size: 24, end: 2 }).width, 48)
  const space = font => measureText(' ', font).width, size = 24
  const bold = { font: 'draw', size, weight: 700 }, regular = { font: 'draw', size, weight: 400 }
  assert.notEqual(space(bold), space(regular))
  near(measureText('\t', { ...bold, base: regular }).width, space(regular) * 2)
  near(measureText('\t', bold).width, space(bold) * 2)
  near(layout(doc(p(t('\t', 'bold'))), { font: 'draw' }).w, space(regular) * 2)
  // 离下一个制表位不到半个「0」宽就跳到再下一个（WebKit 26，2026-12-16 量得 276 组，#709）；Chromium 是半个空格。
  near(measureText('mi\t', { font: 'sans', size: 18 }).width, 33.984, 1e-6)
  near(inChromium(() => measureText('mi\t', { font: 'sans', size: 18 }).width), 25.488, 1e-6)
})

test('测宽缓存区分等宽数字、希伯来排版、前缀、镜像和段落字体', () => {
  for (const [text, variants] of [
    ['1To(8', [{}, { tabular: true }, { hebrew: true }, { end: 2 }, { level: 1 }]],
    ['a\tb', [{}, { base: { font: 'mono', size: 31 } }, { offset: 5 }, { end: 2 }]],
  ]) {
    const measure = extra => measureText(text, { font: 'draw', size: 31, ...extra }).width
    const once = variants.map(measure), again = [...variants].reverse().map(measure).reverse()
    assert.deepEqual(again, once)
    assert.equal(new Set(once).size, variants.length, text)
  }
})

test('WebKit 的基线：上升部和下降部取字体原值，基线落在 1/64 像素上、向下取', () => {
  // 2026-12-16 在 WebKit 26 里量得（#709），以 1/64 像素计。手写体 12.5、20、32 号正落在整数上，WebKit 读的
  // 上升部比字体表低一丝，基线就低 1/64。
  assert.deepEqual(fontMetrics({ font: 'sans', size: 24 }), { ascent: 24.6, descent: 6.6 })
  const measured = [['sans', 12, 806], ['mono', 20, 1344], ['serif', 41.25, 2772],
    ['draw', 12, 786], ['draw', 12.5, 819], ['draw', 20, 1311], ['draw', 32, 2098]]
  for (const [font, size, sixtyfourths] of measured) {
    assert.equal(lineBaseline(stackedHeight(size), fontMetrics({ font, size })) * 64, sixtyfourths, `${font} ${size}`)
  }
})

test('Chromium 的基线：上升部和下降部取整像素，半像素向下', () => inChromium(() => {
  assert.deepEqual(fontMetrics({ font: 'sans', size: 24 }), { ascent: 25, descent: 7 })
  for (const font of ['draw', 'sans', 'serif', 'mono']) for (const size of [12, 18, 24.5, 48]) {
    const { ascent, descent } = fontMetrics({ font, size })
    assert.ok(Number.isInteger(ascent) && Number.isInteger(descent))
    assert.ok(Number.isInteger(lineBaseline(size * 1.35, { ascent, descent })))
  }
  assert.equal(lineBaseline(32.390625, { ascent: 25, descent: 7 }), 25)
}))

test('绘制分组：WebKit 每种格式一组，Chromium 同字形的连排，位置首尾相接', () => {
  const grouped = expected => {
    const [line] = layout(doc(p(t('A'), t('V', 'underline'), t('A', 'highlight'), t('b', 'bold'), t('c', 'code')))).lines
    const groups = linePieces(line, 'sans')
    assert.deepEqual(groups.map(group => group.pieces.map(piece => piece.text)), expected)
    near(groups.reduce((sum, group) => sum + group.width, 0), line.width)
    let left = 0
    for (const group of groups) { near(group.left, left); for (const piece of group.pieces) { near(piece.left, left); left += piece.width } }
  }
  grouped([['A'], ['V'], ['A'], ['b'], ['c']])
  inChromium(() => grouped([['A', 'V', 'A'], ['b'], ['c']]))
  const tabbed = linePieces(layout(doc(p(t('a\tb')))).lines[0], 'sans')
  assert.deepEqual(tabbed.map(group => Boolean(group.tab)), [false, true, false])
  near(tabbed[2].left + tabbed[2].width, layout(doc(p(t('a\tb')))).w)
})

test('右到左的行从左到右绘制，组内片段从右往左排', () => {
  const grouped = expected => {
    const [line] = layout(doc(p(t('שלום '), t('עולם', 'underline'), t(' abc')))).lines, groups = linePieces(line, 'sans')
    assert.deepEqual(groups.map(group => [group.pieces.map(piece => piece.text), group.rtl]), expected)
    const pieces = groups.flatMap(group => group.pieces), at = text => pieces.find(piece => piece.text === text)
    assert.ok(at('שלום ').left > at('עולם').left)
    near(at('שלום ').left + at('שלום ').width, line.width)
    near(groups[1].left, groups[0].width)
  }
  grouped([[['abc'], false], [[' '], true], [['עולם'], true], [['שלום '], true]])
  inChromium(() => grouped([[['abc'], false], [['שלום ', 'עולם', ' '], true]]))
  const [formatted] = layout(doc(p(t('שלום '), t('עולם', 'bold')))).lines
  assert.deepEqual(linePieces(formatted, 'sans').map(group => group.pieces[0].text), ['עולם', 'שלום '])
})

test('高亮区域：同一段合并，只在格式首尾有圆角，高度取文字内容区', () => {
  const areas = (richText, rest) => layout(richText, rest).lines.map(line => lineHighlights(line, 'sans', linePieces(line, 'sans')))
  const [[one, two]] = areas(doc(p(t('a '), t('b', 'highlight'), t('c', 'highlight', 'underline'), t(' '), t('d', 'highlight'))))
  assert.ok(one && two)
  const { ascent, descent } = fontMetrics({ font: 'sans', size: 24 })
  assert.equal(one.height, ascent + descent)
  const wrapped = areas(doc(p(t('a highlighted part that wraps twice', 'highlight'))), { autoSize: false, w: 140 }).map(([area]) => [area.starts, area.ends])
  assert.deepEqual(wrapped[0], [true, false]); assert.deepEqual(wrapped.at(-1), [false, true])
  for (const item of wrapped.slice(1, -1)) assert.deepEqual(item, [false, false])
  // 右到左文字里被方向分成几片的同一段高亮仍是一块，圆角左右对调。
  const [[mixed, ...others]] = areas(doc(p(t('שלום abc 12', 'highlight'))))
  assert.equal(others.length, 0); assert.deepEqual([mixed.starts, mixed.ends], [true, true])
  const right = areas(doc(p(t('זהו טקסט ארוך מספיק כדי לגלוש', 'highlight'))), { autoSize: false, w: 160 })
  assert.deepEqual([right[0][0].starts, right[0][0].ends], [false, true])
})

test('软连字符折行时显示连字符，格式和原文位置不变', () => {
  const [first] = layout(doc(p(t('soft\u00adhyphen', 'underline'))), { autoSize: false, w: 60 }).lines
  assert.equal(first.text, 'soft\u00ad')
  assert.equal(first.runs.map(run => run.text).join(''), 'soft\u2010')
  assert.ok(first.runs.every(run => run.underline))
})

test('对照材料固定为 472 组，没有未校准的字，四种对象都有有限的尺寸', () => {
  assert.equal(richCases().length, 472)
  const corpus = richTextCorpus({ textLayout, getShapeTextLayout: shape => ({ unknown: [], ...getShapeTextLayout(shape) }) })
  assert.equal(corpus.length, 472)
  for (const row of corpus) for (const type of ['text', 'geo', 'note', 'arrow']) {
    const result = row[type], where = `${row.font}/${row.name}/${type}`
    assert.deepEqual(result.unknown, [], where)
    assert.ok([result.w, result.h].every(value => Number.isFinite(value) && value > 0), where)
    for (const line of result.lines) assert.ok([line.left, line.top, line.width, line.baseline].every(Number.isFinite), where)
  }
})

test('直接排普通文字的调用方不受格式支持影响', () => {
  const result = layoutText('a b\nc', { font: 'sans', size: 24 })
  assert.deepEqual(result.lines.map(line => [line.text, line.weight, line.direction, line.indent]), [['a b', 400, 'ltr', 0], ['c', 400, 'ltr', 0]])
  assert.equal(result.h, 2 * 24 * 1.35)
  assert.equal(layoutText('AV', { font: 'sans', size: 24, weight: 700 }).w, measureText('AV', { font: 'sans', size: 24, weight: 700 }).width)
})
