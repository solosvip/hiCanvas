import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { measureText, textLayout } from '../renderer/geometry.js'
import { bidiLevels, hasRightToLeft, hebrewScript, mirrored, textDirection, visualOrder } from '../renderer/text-bidi.js'
import { richTextRuns, splitByDirection } from '../renderer/text-runs.js'

const t = (text, ...marks) => ({ type: 'text', text, ...(marks.length && { marks: marks.map(type => ({ type })) }) })
const p = (...content) => ({ type: 'paragraph', content })
const doc = (...content) => ({ type: 'doc', content })
const layout = (richText, rest) => textLayout({ font: 'sans', size: 'm', scale: 1, autoSize: true, w: 200, richText, ...rest })
const levels = (text, direction) => bidiLevels(text, direction).join('')
const order = (text, direction) => visualOrder(text, bidiLevels(text, direction), direction, 0, text.length).map(run => text.slice(run.start, run.end))

test('首个有方向的字决定段落方向，数字、标点和空白不算', () => {
  for (const text of ['abc', '中文', '', '123', '12 (x) שלום']) assert.equal(textDirection(text), 'ltr', text)
  for (const text of ['שלום abc', '12 «שלום»', 'مرحبا', '  (ش)']) assert.equal(textDirection(text), 'rtl', text)
  assert.equal(hasRightToLeft('abc 中文 12'), false)
  assert.equal(hasRightToLeft('abc ש'), true)
})

test('双向算法：嵌入的词、数字和中性字符取得正确的层级', () => {
  assert.equal(levels('abc שלום xyz', 'ltr'), '000011110000')
  assert.equal(levels('שלום abc', 'rtl'), '11111222')
  assert.equal(levels('שלום 12', 'rtl'), '1111122')
  assert.equal(levels('שלום 12', 'ltr'), '1111122')
  // 货币与百分号随相邻数字，数字中间的点和逗号不断开。
  assert.equal(levels('ש 1,2.5%', 'rtl'), '11222222')
  // 阿拉伯字母之后的数字按阿拉伯数字处理，百分号不再跟随。
  assert.equal(levels('م 1%', 'rtl'), '1121')
  // 句末标点随段落方向。
  assert.equal(levels('abc!', 'rtl'), '2221')
  assert.equal(levels('abc שלום!', 'ltr'), '000011110')
})

test('双向算法：成对括号跟随括号内的文字，而不是各自跟随邻居', () => {
  assert.equal(levels('א (ב) c', 'ltr'), '1111100')
  assert.equal(levels('a (ב) c', 'ltr'), '0001000')
  assert.equal(levels('ש (abc) ש', 'rtl'), '111222111')
  // 括号内有段落方向的字时随段落，即使前文是另一个方向。
  assert.equal(levels('א (a ב) c', 'ltr'), '100001000')
  assert.equal(levels('ש [abc', 'rtl'), '111222')
})

test('一行的视觉次序从左到右，段落和制表位两侧各自独立', () => {
  assert.deepEqual(order('abc שלום xyz', 'ltr'), ['abc ', 'שלום', ' xyz'])
  assert.deepEqual(order('שלום abc', 'rtl'), ['abc', 'שלום '])
  assert.deepEqual(order('א 12 ב', 'rtl'), [' ב', '12', 'א '])
  assert.deepEqual(order('אב\tגד', 'rtl'), ['אב\tגד'])
  assert.deepEqual(order('אב\tגד', 'ltr'), ['אב', '\t', 'גד'])
  assert.deepEqual(visualOrder('שלום abc', bidiLevels('שלום abc', 'rtl'), 'rtl', 0, 8).map(run => run.rtl), [false, true])
})

test('右到左片段里的括号按镜像字形测宽和绘制，希伯来片段不做字偶距', () => {
  assert.equal(mirrored('(a<b]'), ')a>b[')
  assert.equal(mirrored('«》中'), '»《中')
  assert.equal(measureText('((', { font: 'draw', size: 48, level: 1 }).width, measureText('))', { font: 'draw', size: 48 }).width)
  assert.deepEqual(hebrewScript('abc (שלום) 12'), [false, false, false, false, false, true, true, true, true, false, false, false, false])
  assert.deepEqual(hebrewScript('שלום 12!'), Array(8).fill(true))
  assert.deepEqual(hebrewScript('12 שלום'), Array(7).fill(true))
  const kerned = measureText('AV', { font: 'sans', size: 48 }).width, plain = measureText('AV', { font: 'sans', size: 48, hebrew: true }).width
  assert.equal(plain, ['A', 'V'].reduce((sum, text) => sum + measureText(text, { font: 'sans', size: 48 }).width, 0))
  assert.ok(kerned < plain)
})

test('方向或文字不同的部分各自成段，格式仍然保留', () => {
  const { runs } = richTextRuns(doc(p(t('ab שלום 12', 'bold'))))
  const parts = splitByDirection(runs, 'ab שלום 12', bidiLevels('ab שלום 12', 'ltr'), 0)
  assert.deepEqual(parts.map(part => [part.text, part.level, Boolean(part.hebrew), part.weight]), [['ab ', 0, false, 700], ['שלום ', 1, true, 700], ['12', 2, true, 700]])
})

test('同一方向里希伯来与阿拉伯文字分开排', () => {
  const text = 'שלום مرحبا', { runs } = richTextRuns(doc(p(t(text))))
  assert.deepEqual(splitByDirection(runs, text, bidiLevels(text, 'rtl'), 0).map(part => [part.text, Boolean(part.hebrew)]), [['שלום ', true], ['مرحبا', false]])
})

test('右到左段落按段落方向靠边，显式方向优先于文字判断', () => {
  const props = { autoSize: false, w: 300 }
  const right = layout(doc(p(t('שלום'))), props).lines[0], left = layout(doc(p(t('abc'))), props).lines[0]
  assert.equal(right.direction, 'rtl'); assert.equal(right.left, 300 - right.alignWidth); assert.equal(left.left, 0)
  const forced = layout(doc({ ...p(t('abc!')), attrs: { dir: 'rtl' } }), props).lines[0]
  assert.equal(forced.direction, 'rtl'); assert.equal(forced.left, 300 - forced.alignWidth)
  assert.deepEqual(forced.order.map(run => forced.text.slice(run.start, run.end)), ['!', 'abc'])
  const auto = layout(doc({ ...p(t('abc')), attrs: { dir: 'auto' } }), props).lines[0]
  assert.equal(auto.direction, 'ltr')
  // 结尾对齐把右到左段落放到左边；居中不受方向影响。
  assert.equal(layout(doc(p(t('שלום'))), { ...props, textAlign: 'end' }).lines[0].left, 0)
  assert.equal(layout(doc(p(t('שלום'))), { ...props, textAlign: 'middle' }).lines[0].left, (300 - right.alignWidth) / 2)
})

test('希伯来与阿拉伯字母有校准宽度，连写的阿拉伯词按整词测量', () => {
  for (const font of ['draw', 'sans', 'serif', 'mono']) for (const weight of [400, 700]) for (const text of ['שלום עולם', 'مرحبا بالعالم']) {
    const result = measureText(text, { font, weight, size: 24 })
    assert.deepEqual(result.unknown, [], `${font}/${weight} ${text}`); assert.ok(result.width > 24 && result.width < 24 * text.length)
  }
  const joined = measureText('بب', { font: 'sans', size: 24 }).width, single = measureText('ب', { font: 'sans', size: 24 }).width
  assert.notEqual(joined, single * 2)
})

test('嵌入方向控制符没有排版，明确报告而不改动文字', () => {
  const source = doc(p(t('a\u202eb\u202c')))
  const before = structuredClone(source), result = richTextRuns(source)
  assert.deepEqual(result.unsupported, ['bidiControls'])
  assert.equal(result.text, 'a\u202eb\u202c'); assert.deepEqual(source, before)
})
