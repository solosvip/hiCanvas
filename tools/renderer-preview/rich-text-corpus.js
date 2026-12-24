// Synthetic formatted text for #262: every format, list and direction, in all
// four fonts. Node and the browser must lay these out bit-identically.
const t = (text, ...marks) => ({ type: 'text', text, ...(marks.length && { marks: marks.map(mark => typeof mark === 'string' ? { type: mark } : mark) }) })
const p = (...content) => ({ type: 'paragraph', ...(content.length && { content }) })
const h = (level, ...content) => ({ type: 'heading', attrs: { level }, ...(content.length && { content }) })
const li = (...content) => ({ type: 'listItem', content })
const ul = (...content) => ({ type: 'bulletList', content })
const ol = (start, ...content) => ({ type: 'orderedList', attrs: { start }, content })
const doc = (...content) => ({ type: 'doc', content })
const br = { type: 'hardBreak' }
const link = { type: 'link', attrs: { href: 'https://example.invalid/a' } }
const items = (count, text = 'item') => Array.from({ length: count }, (_, i) => li(p(t(`${text} ${i + 1}`))))
const S = 'Hag 中文 AV12'

export const richSamples = {
  plain: doc(p(t(S))), twoLines: doc(p(t(S)), p(), p(t('end'))), breaks: doc(p(t('a'), br, t('b', 'highlight'), { ...br, marks: [{ type: 'highlight' }] }, t('c', 'highlight'))),
  bold: doc(p(t('a '), t(S, 'bold'), t(' b'))), italic: doc(p(t('a '), t(S, 'italic'), t(' b'))), boldItalic: doc(p(t('a '), t(S, 'bold', 'italic'), t(' b'))),
  code: doc(p(t('a '), t(S, 'code'), t(' b'))), codeBold: doc(p(t('a '), t(S, 'bold', 'code'), t(' b'))), codeItalic: doc(p(t('a '), t(S, 'italic', 'code'), t(' b'))),
  highlight: doc(p(t('a '), t(S, 'highlight'), t(' b'))), strike: doc(p(t('a '), t(S, 'strike'), t(' b'))), underline: doc(p(t('a '), t(S, 'underline'), t(' b'))), link: doc(p(t('a '), t(S, link), t(' b'))),
  everything: doc(p(t('a '), t('link code', link, 'code'), t(' '), t('strike code', 'strike', 'code', 'highlight'), t(' '), t('under', 'bold', 'underline', 'strike'), t(' '), t('linked', link, 'bold', 'italic', 'strike'), t(' end'))),
  kerning: doc(p(t('A'), t('V', 'underline'), t('A'), t('T', 'highlight'), t('To'))),
  tabs: doc(p(t('a\tb'), t('\tc', 'bold'), t('\td', 'underline'))),
  headings: doc(p(t('P')), ...[1, 2, 3, 4, 5, 6].map(level => h(level, t(`H${level} ${S}`))), p(t('P'))),
  headingFirst: doc(h(1, t(S)), p(t('P'))), headingLast: doc(p(t('P')), h(3, t(S))), headingEmpty: doc(h(1), p(t('P'))),
  headingMarks: doc(h(1, t('a '), t('bold', 'bold'), t(' '), t('it', 'italic'), t(' '), t('code', 'code'), t(' '), t('link', link))),
  bullets: doc(ul(li(p(t(S))), li(p(t('two'))))), nested: doc(ul(li(p(t('one')), ul(li(p(t('two')), ul(li(p(t('three')), ul(li(p(t('four'))))))))), li(p(t('end'))))),
  listAround: doc(p(t('P')), ul(li(p(t('one'))), li(p(t('two')))), p(t('a longer closing line'))),
  numbers: doc(ol(1, li(p(t(S))), li(p(t('two'))))), numbers9: doc(ol(1, ...items(9))), numbers10: doc(ol(1, ...items(10))), numbers12: doc(ol(98, ...items(12))), negative: doc(ol(-1, ...items(3))),
  numbersNested: doc(ol(1, li(p(t('one')), ol(4, li(p(t('two'))), li(p(t('three'))))))), mixedLists: doc(ul(li(p(t('a')), ol(1, li(p(t('b')), ul(li(p(t('c'))))))), li(p(t('d'))))),
  itemParagraphs: doc(ul(li(p(t('a')), p(t('second para'))), li(p(t('c'))))), itemHeading: doc(ul(li(h(2, t('head in li'))), li(p(t('x'))))),
  itemMarks: doc(ol(1, li(p(t('bold', 'bold'))), li(p(t('code', 'code'))), li(p(t('mark', 'highlight'))))), emptyItem: doc(ul(li(p()), li(p(t('x'))))), listInItem: doc(ul(li(p(), ul(li(p(t('inner'))))))),
  hebrew: doc(p(t('שלום עולם abc'))), hebrewMixed: doc(p(t('abc שלום 123 xyz'))), hebrewNumbers: doc(p(t('מחיר 12.5% (שקל) ועוד [abc 7]'))), hebrewMarks: doc(p(t('שלום '), t('עולם', 'bold'), t(' abc ', 'highlight'), t('סוף', 'underline', 'code'))),
  arabic: doc(p(t('مرحبا بالعالم'))), arabicProse: doc(p(t('هذا نص تجريبي باللغة العربية مع 123 رقم و English'))), arabicMarks: doc(p(t('مرحبا '), t('بالعالم', 'bold'), t(' نص', 'highlight'))),
  rtlList: doc(ul(li(p(t('שלום'))), li(p(t('עולם'))))), rtlHeading: doc(h(2, t('שלום עולם')), p(t('abc'))), rtlForced: doc({ ...p(t('abc def!')), attrs: { dir: 'rtl' } }), rtlBreaks: doc(p(t('שלום'), br, t('abc 1'))), rtlTabs: doc(p(t('א\tב\tג'))),
}
export const richWrapSamples = {
  code: doc(p(t('start '), t('some inline code that is long enough to wrap twice', 'code'), t(' end'))), heading: doc(h(2, t('A heading long enough to wrap into several lines'))),
  bullets: doc(ul(li(p(t('An item long enough to wrap into several lines 中文内容也要换行'))), li(p(t('two'))))), nested: doc(ul(li(p(t('outer item long enough to wrap')), ul(li(p(t('inner item long enough to wrap again and again'))))))),
  numbers: doc(ol(9, li(p(t('An item long enough to wrap into several lines'))), li(p(t('two'))))), highlight: doc(p(t('start '), t('a highlighted part long enough to wrap twice', 'highlight'), t(' end'))),
  longWord: doc(p(t('Supercalifragilisticexpialidocious', 'code'))), mixed: doc(p(t('Some words 中文 '), t('in bold', 'bold'), t(' and then '), t('a link that wraps', link), t(' to the next line.'))),
  hebrew: doc(p(t('זהו טקסט לדוגמה בעברית עם English באמצע ועוד כמה מילים'))), arabic: doc(p(t('هذا نص تجريبي طويل باللغة العربية مع كلمات English كثيرة'))), rtlItem: doc(ul(li(p(t('זהו פריט ארוך מספיק כדי לגלוש לשורה הבאה'))))),
}

export const richFonts = ['draw', 'sans', 'serif', 'mono'], richAligns = ['start', 'middle', 'end']
// What the browser probe (rich-text-probe.js) compares with the editing view: every font with every kind of object it has
// there, two a part, each part a stage of its own: all of it took 52 s in one (#918).
const richKinds = richFonts.flatMap(font => (['draw', 'sans'].includes(font) ? ['text', 'geo', 'note', 'arrow'] : ['text']).map(type => [font, type]))
export const richParts = Array.from({ length: Math.ceil(richKinds.length / 2) }, (_, i) => richKinds.slice(i * 2, i * 2 + 2))
export const richCases = () => richFonts.flatMap(font => [
  ...Object.entries(richSamples).flatMap(([name, richText]) => [{ font, name, richText, w: null }, { font, name, richText, w: 420 }]),
  ...Object.entries(richWrapSamples).flatMap(([name, richText]) => [140, 220].map(w => ({ font, name, richText, w }))),
])
const common = ({ lines, w, h, unknown, unsupported }) => ({ w, h, unknown, unsupported, lines: lines.map(({ text, left, top, width, alignWidth, indent, size, height, baseline, direction, order, markers }) => ({ text, left, top, width, alignWidth, indent, size, height, baseline, direction, order, markers })) })
export function richTextCorpus({ textLayout, getShapeTextLayout }) {
  const result = []
  for (const { font, name, richText, w } of richCases()) {
    const align = richAligns[result.length % 3]
    const props = { richText, font, size: 'm', scale: 1, w: w || 260 }
    const shape = (type, rest) => common(getShapeTextLayout({ type, props: { ...props, ...rest } }))
    result.push({ font, name, w, align,
      text: common(textLayout({ ...props, size: 'l', scale: 2, autoSize: !w, textAlign: align })),
      geo: shape('geo', { h: 160, growY: 0, scale: 1.5, align, verticalAlign: 'middle' }),
      note: shape('note', { growY: 0, align, verticalAlign: 'middle' }),
      arrow: shape('arrow', { kind: 'arc', start: { x: 0, y: 0 }, end: { x: 500, y: 0 }, bend: 0, labelPosition: .5, arrowheadStart: 'none', arrowheadEnd: 'none' }),
    })
  }
  return result
}
