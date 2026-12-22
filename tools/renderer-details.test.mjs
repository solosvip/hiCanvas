import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { atom } from '@tldraw/state'
import { createCanvasSnapshot, createCanvasStore } from '../model/index.js'
import { executeCanvasCommands } from '../engine/index.js'
import { createExportScene, serializeExportScene } from '../renderer/export-scene.js'
import { exportBounds } from '../renderer/export-bounds.js'
import { textOutline, textOutlineRule, textOutlineUnit, TextOutline, nextOutlineBoard, pageCopies, exportCopies, pageOutline, exportOutline } from '../renderer/text-outline.js'
import { cardShadow, cardShadowBoxes, pageRotation, ShadowSvg, alphaFill, shadows } from '../renderer/card-shadow.js'
import { embedShadow } from '../renderer/embed-content.js'
import { FrameBody, followZoom, frameRect } from '../renderer/frame-body.js'
import { plainId } from '../renderer/export-ids.js'
import { prepareNodeTextLayout } from '../server/text-layout.mjs'
import { sanitizeSvg } from '../server/svg-sanitize.mjs'
import { MediaPlaceholder, exportPlaceholder } from '../renderer/media-placeholder.js'
import { ImageShape } from '../renderer/image.js'
import { Bookmark } from '../renderer/bookmark.js'
import { Embed } from '../renderer/embed.js'
import { formatLayers } from '../renderer/text-format.js'
import { Connection } from '../renderer/connection.js'
import { exportBookmark } from '../renderer/export-bookmark.js'
import { CanvasOverlays, checkedOverlays } from '../renderer/overlays.js'
import { cardPaints, placeholderPaints, filmShadow } from '../renderer/text-tokens.js'
import { themeBoard, themeFrame } from './renderer-preview/theme-readings.js'
import { noteShadow, noteShadowReach } from '../renderer/note-shadow.js'
import { exportFrameTitle } from '../renderer/export-frame-title.js'
import { colorPaint, NOTE_SHADOW } from '../renderer/palette.js'

const themes = ['light', 'dark'], around = [[0, -1], [0, 1], [-1, -1], [1, -1], [1, 1], [-1, 1]]
const p = (...content) => ({ type: 'paragraph', content }), t = (text, ...marks) => ({ type: 'text', text, marks: marks.map(type => ({ type, ...(type === 'link' && { attrs: { href: 'https://example.invalid/' } }) })) })
const doc = (...content) => ({ type: 'doc', content })
const shape = (id, shapeType, props, rest) => ({ type: 'create_shape', id: `shape:${id}`, shapeType, props, ...rest })
const put = (id, type, props, rest) => ({ type: 'put', record: { id: `shape:${id}`, typeName: 'shape', type, parentId: 'page:page', index: 'a1', x: 0, y: 0, rotation: 0, isLocked: false, opacity: 1, meta: {}, props, ...rest } })
const board = (...commands) => executeCanvasCommands(createCanvasSnapshot(), commands).snapshot
const svg = (snapshot, theme = 'light') => serializeExportScene(createExportScene(snapshot), { width: 100, height: 100, bounds: { x: 0, y: 0, w: 100, h: 100 } }, { theme, renderToStaticMarkup })
const markup = (...args) => renderToStaticMarkup(h(...args))
const places = around.map(([x, y]) => `translate(${x} ${y})`)
const count = (text, pattern) => (text.match(pattern) || []).length

// Electron's pages until it goes: the same layout with Chromium's placement (#709).
const inChromium = run => { prepareNodeTextLayout({ engine: 'chromium' }); try { return run() } finally { prepareNodeTextLayout({ engine: 'webkit' }) } }
test('文字描边的粗细等于旧版读数：0.35 以下没有，平时 1 个单位，放大过 2 倍后是屏幕 2 像素', () => {
  for (const zoom of [.05, .1, .2, .25, .3, .34, .3499]) assert.equal(textOutlineUnit(zoom), 0, zoom)
  for (const zoom of [.35, .36, .4, .5, .75, 1, 1.5, 2]) assert.equal(textOutlineUnit(zoom), 1, zoom)
  for (const zoom of [2.5, 4, 8]) assert.equal(textOutlineUnit(zoom) * zoom, 2, zoom)
})

test('描边是六份不模糊的画板底色：上、下和四角', () => {
  for (const theme of themes) {
    const shadows = unit => around.map(([x, y]) => `${x * unit}px ${y * unit}px 0 ${themeBoard[theme]}`).join(', ')
    assert.equal(textOutline(theme), shadows(1)); assert.equal(textOutline(theme, 4), shadows(.5)); assert.equal(textOutline(theme, .2), 'none')
    assert.deepEqual([exportOutline(theme, 'a'), pageOutline(theme)], [{ color: themeBoard[theme], id: 'a' }, { color: themeBoard[theme] }])
  }
  assert.deepEqual(exportCopies, places)
  assert.deepEqual(pageCopies, around.map(([x, y]) => ({ style: { transform: `translate(calc(${x} * var(--canvas-text-outline)), calc(${y} * var(--canvas-text-outline)))` } })))
})

test('画面上一条规则管这一个画板的所有文字，只在粗细变了才改写；便签不在内', () => {
  const rule = textOutlineRule('7', .5)
  assert.ok(rule.startsWith('[data-text-outline="7"] :is([data-shape-text], [data-connection-label]) { --canvas-text-outline: 0.5px; text-shadow: 0px -0.5px 0 var(--color-canvas-background), '))
  assert.equal(count(rule, /0 var\(--color-canvas-background\)/g), 6); assert.doesNotMatch(rule, /note|display/)
  const none = textOutlineRule('7', 0)
  assert.match(none, /text-shadow: none; }/); assert.match(none, /\[data-text-outline="7"\] \[data-text-outline-copy\] { display: none; }/)
  for (const [z, unit] of [[1, 1], [2, 1], [4, .5], [.2, 0]]) assert.equal(markup(TextOutline, { camera: atom('camera', { x: 0, y: 0, z }), board: '7' }), `<style>${textOutlineRule('7', unit)}</style>`)
  assert.notEqual(nextOutlineBoard(), nextOutlineBoard())
})

// The copies of an outline in a picture: one drawn and five that refer to it.
const copiesIn = xml => [...xml.matchAll(/<g data-text-outline-copy="" aria-hidden="true" fill="([^"]+)"><g transform="([^"]+)"><g id="([^"]+)">([^]*?)<\/g><\/g>((?:<use href="#[^"]+" transform="[^"]+"><\/use>)*)<\/g>/g)]
  .map(([, color, first, id, drawn, uses]) => ({ color, id, drawn, places: [first, ...[...uses.matchAll(/href="#([^"]+)" transform="([^"]+)"/g)].map(([, to, place]) => to === id ? place : `?${to}`)] }))

test('导出的描边是真的字：每组字先画六份底色，再画字；便签没有；高亮里的字不描', () => {
  const props = { color: 'black', font: 'sans', size: 'm' }
  for (const theme of themes) {
    for (const snapshot of [board(shape('a', 'text', { ...props, richText: doc(p(t('Outline'))) })), board(shape('a', 'geo', { ...props, labelColor: 'black', fill: 'none', dash: 'solid', richText: doc(p(t('Outline'))) })), board(shape('a', 'arrow', { ...props, labelColor: 'black', fill: 'none', end: { x: 400, y: 0 }, richText: doc(p(t('Outline'))) }))]) {
      const xml = svg(snapshot, theme), copies = copiesIn(xml)
      assert.equal(count(xml, />Outline</g), 2, theme); assert.equal(count(xml, /data-text-outline-copy/g), 1); assert.equal(copies.length, 1)
      assert.deepEqual([copies[0].color, copies[0].places.sort()], [themeBoard[theme], [...places].sort()]); assert.match(copies[0].drawn, /^<text[^]*>Outline</)
      assert.ok(xml.lastIndexOf('data-text-outline-copy') < xml.lastIndexOf('>Outline<'), '字在描边之上')
      // Chromium draws a text shadow at the wrong size in PNG files.
      assert.doesNotMatch(xml, /text-shadow:0|text-shadow:-?[1-9]/)
    }
    assert.equal(count(svg(board(shape('a', 'note', { color: 'blue', labelColor: 'black', richText: doc(p(t('Outline'))) })), theme), /data-text-outline-copy/g), 0)
    const copies = copiesIn(svg(board(shape('a', 'text', { ...props, richText: doc(p(t('Plain'), t('Marked', 'highlight'), t('Link', 'link'))) })), theme)).filter(({ drawn }) => drawn.startsWith('<text'))
    // One after another: the words in front, the highlight, the marked words, the link.
    const shown = list => list.map(({ drawn }) => [...drawn.matchAll(/<tspan([^>]*)>([^<]+)</g)]
      .filter(([, attributes]) => !/fill="none"/.test(attributes)).map(([,, text]) => text))
    assert.deepEqual(shown(copies), [['Plain'], ['Link']])
    copies.forEach(({ drawn }) => assert.doesNotMatch(drawn, /#3182ed/))
    assert.equal(count(svg(board(shape('a', 'text', { ...props, richText: doc(p(t('Marked', 'highlight'))) })), theme), /data-text-outline-copy/g), 0)
  }
})

test('描边引用的编号在整张图里不重复，也不以数字开头', () => {
  const list = content => ({ type: 'orderedList', attrs: { start: 1 }, content: [{ type: 'listItem', content: [content] }] })
  const props = { color: 'black', labelColor: 'black', font: 'sans', size: 'm', richText: doc(p(t('A', 'underline', 'strike'), t('b', 'bold')), p(t('c')), list(list(p(t('d'))))) }
  const { labelColor, ...text } = props, xml = svg(board(shape('1', 'text', text), shape('2', 'geo', { ...props, fill: 'none', dash: 'solid' }), shape('3', 'arrow', { ...props, end: { x: 400, y: 0 } }), shape('4', 'arrow', { ...props, end: { x: 400, y: 0 } }), shape('1-0', 'text', text), shape('1 0', 'text', text), shape('1.20.0', 'text', text)))
  const ids = [...xml.matchAll(/ id="([^"]+)"/g)].map(match => match[1])
  assert.ok(ids.length > 20); assert.equal(new Set(ids).size, ids.length); ids.forEach(id => assert.match(id, /^[a-z_][\w.-]*$/))
  copiesIn(xml).forEach(copy => assert.deepEqual(copy.places.sort(), [...places].sort()))
  assert.ok(count(xml, /data-text-marker/g) >= 14, '同一行的两个编号')
  // Short, and what may not stand in an ID is spelled so that two objects never meet.
  assert.deepEqual(['shape:a_b-C1', 'shape:a b', 'shape:a.20.b', 'shape:中'].map(id => plainId({ id })), ['sa_5f_b-C1', 'sa_20_b', 'sa_2e_20_2e_b', 's_4e2d_'])
})

// What a line is made of, from back to front; copies of one thing count once.
function layers(xml) {
  const names = []
  const layer = /(<g data-text-outline-copy[^>]*>(?:<g transform[^>]*><g id[^>]*>)?)?/.source
  const painted = /<(?:path data-text-highlight|(?:svg|path) data-text-underline|rect data-text-strike|text)\b[^>]*>(?:<text\b[^>]*>)?/.source
  const spans = /(?:<tspan(?![^>]*fill="none")[^>]*>[^<]*|<tspan[^>]*fill="none"[^>]*>[^<]*|<\/tspan>)*/.source
  for (const [tag, copy] of xml.slice(xml.indexOf('data-text-line')).matchAll(new RegExp(layer + painted + spans, 'g'))) {
    const kind = /text-highlight|text-underline|text-strike/.exec(tag)?.[0].slice(5) || 'letters'
    const text = kind === 'letters' ? [...tag.matchAll(/<tspan(?![^>]*fill="none")[^>]*>([^<]+)/g)].map(match => match[1]).join('') : '', name = `${copy ? '描' : ''}${{ highlight: '高亮', underline: '下划线', strike: '删除线', letters: '字' }[kind]}${text}`
    if (names.at(-1) !== name) names.push(name)
  }
  return names
}

test('导出的 SVG 贴回来不走样：净化后描边还在，没有滤镜的投影藏在卡片后面', async () => {
  const xml = svg(board(shape('a_b', 'text', { color: 'black', font: 'sans', size: 'm', richText: doc(p(t('A', 'underline'), t('b', 'strike'))) })))
  const clean = sanitizeSvg(xml).bytes.toString()
  assert.equal(count(clean, /<use /g), count(xml, /<use /g)); assert.ok(count(xml, /<use /g) >= 10)
  // The picture says which Chinese it is, and keeps saying so through the sanitizer.
  assert.match(xml, /<svg [^>]*xml:lang="zh-CN"/); assert.match(clean, /<svg [^>]*xml:lang="zh-CN"/)
  const forged = sanitizeSvg('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9" xml:lang="javascript:x"><rect width="9" height="9"/></svg>')
  assert.doesNotMatch(forged.bytes.toString(), /javascript/); assert.equal(forged.warnings.length, 1)
  const shadow = sanitizeSvg(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100">${markup(ShadowSvg, { id: plainId({ id: 'shape:a_b' }), w: 100, h: 50, radius: 8, rotation: 1 })}</svg>`).bytes.toString()
  assert.equal(count(shadow, /<rect /g), 2); assert.doesNotMatch(shadow, /filter|<rect [^>]*(?: x=| y=|transform)/)
})

test('导出的字、线和高亮按画面的先后画：下划线不被描边盖住，高亮盖住前一个字的描边', () => {
  const text = (...content) => layers(svg(board(shape('a', 'text', { color: 'black', font: 'sans', size: 'm', richText: doc(p(...content)) }))))
  assert.deepEqual(text(t('One', 'underline', 'strike')), ['描下划线', '描字One', '下划线', '字One', '删除线'])
  assert.deepEqual(text(t('A'), t('T', 'highlight'), t('o')), ['描字A', '字A', '高亮', '字T', '描字o', '字o'])
  assert.deepEqual(text(t('A', 'strike'), t('b')), ['描字A', '字A', '删除线', '描字b', '字b'])
  // Chromium's line through has an outline of its own; WebKit's page gives it none.
  inChromium(() => assert.deepEqual(text(t('A', 'strike'), t('b')), ['描字A', '字A', '描删除线', '删除线', '描字b', '字b']))
  // A line with a visual order has its highlights first, as on the page.
  // WebKit's parts of it stand from left to right; Chromium keeps one group in reading order.
  assert.deepEqual(text(t('שלום '), t('עולם', 'highlight')), ['高亮', '字עולם', '描字שלום ', '字שלום '])
  inChromium(() => assert.deepEqual(text(t('שלום '), t('עולם', 'highlight')), ['高亮', '描字שלום ', '字שלום ', '字עולם']))
  assert.deepEqual(text(t('A שלום '), t('B', 'highlight'))[0], '高亮')
  // Without an outline nothing covers anything, unless it is a highlight.
  const note = (...content) => layers(svg(board(shape('a', 'note', { color: 'yellow', labelColor: 'black', font: 'sans', size: 'm', richText: doc(p(...content)) }))))
  assert.deepEqual(note(t('A', 'underline'), t('b')), ['下划线', '字A', '字b'])
  inChromium(() => assert.deepEqual(note(t('A', 'underline'), t('b')), ['下划线', '字Ab']))
  // The page draws the line under a tab too; a tab itself is no letter.
  assert.deepEqual(note(t('a'), t('\tb', 'underline')), ['字a', '下划线', '字b'])
  assert.deepEqual(note(t('a'), t('\t', 'strike'), t('b')), ['字a', '删除线', '字b'])
  assert.deepEqual(note(t('A'), t('T', 'highlight')), ['字A', '高亮', '字T'])
})

test('箭头标签在画面上：字的描边不切断它自己的下划线', () => {
  const at = richText => { const store = createCanvasStore(); store.loadStoreSnapshot(board(shape('a', 'arrow', { start: { x: 0, y: 0 }, end: { x: 400, y: 0 }, labelColor: 'black', font: 'sans', size: 'm', richText }))); return markup('svg', null, h(Connection, { shape: store.get('shape:a'), scene: { store }, theme: 'light' })) }
  // WebKit copies the letters' outline like their lines', Chromium gives them a text shadow.
  const stacked = () => layers(at(doc(p(t('One', 'underline'), t('two')))))
  assert.deepEqual(stacked(), ['描下划线', '描字One', '下划线', '字One', '描字two', '字two'])
  assert.match(at(doc(p(t('x')))), /<g data-connection-label=""[^>]*style="text-shadow:none"/)
  inChromium(() => { assert.deepEqual(stacked(), ['描下划线', '字One', '下划线', '字two']); assert.doesNotMatch(at(doc(p(t('x')))), /text-shadow/) })
  // Their own shadow would cut the line under them, and a window has none of its own.
  const drawn = tag => [...at(doc(p(t('One', 'underline')))).matchAll(new RegExp(`<${tag} data-text-underline=""[^>]*>`, 'g'))].map(match => match[0])
  // WebKit: the line and six copies as paths, which take no shadow. Chromium: windows on the letters.
  assert.equal(drawn('path').length, 7)
  inChromium(() => {
    const windows = drawn('svg'); assert.equal(windows.length, 7)
    windows.forEach(window => assert.match(window, /style="text-shadow:none"/))
  })
  // Numbers have their outline as the letters have it: the shadow of the rule, or copies.
  const listed = () => {
    const list = at(doc({ type: 'orderedList', attrs: { start: 1 }, content: [{ type: 'listItem', content: [p(t('x'))] }] }))
    return [count(list, />1\.</g), count(list, /data-text-outline-copy/g)]
  }
  assert.deepEqual(listed(), [7, 12])
  inChromium(() => assert.deepEqual(listed(), [1, 0]))
})

test('导出的网页文字基线落在画面放字的像素上，箭头标签留在排版的位置', () => {
  const baselines = (type, props) => [...svg(board(shape('a', type, { color: 'black', font: 'sans', richText: doc(p(t('x')), p(t('y', 'code')), { type: 'orderedList', attrs: { start: 1 }, content: [{ type: 'listItem', content: [p(t('z'))] }] }), ...props }))).matchAll(/<text[^>]* y="([^"]+)"/g)].map(match => Number(match[1]))
  const labels = [['text', { size: 'm' }], ['text', { size: 'xl', scale: 1.5 }],
    ['geo', { labelColor: 'black', size: 'l', w: 301, h: 201.5, fill: 'none', dash: 'solid' }], ['note', { labelColor: 'black', size: 'm' }]]
  const onEvery = step => {
    for (const [type, props] of labels) {
      const found = baselines(type, props); assert.ok(found.length > 3)
      assert.ok(found.every(value => Number.isInteger(value / step)), `${type} ${found}`)
    }
  }
  // WebKit stands the letters of the page on device pixels of a 2x screen, Chromium on whole units.
  onEvery(0.5)
  assert.ok(labels.some(([type, props]) => baselines(type, props).some(value => !Number.isInteger(value))))
  inChromium(() => onEvery(1))
  assert.ok(baselines('arrow', { start: { x: 0, y: 0 }, end: { x: 400, y: 0 }, labelColor: 'black', size: 'm' }).some(value => !Number.isInteger(value)))
})

test('列表的数字有描边，圆点和方块没有', () => {
  const list = type => board(shape('a', 'text', { color: 'black', font: 'sans', size: 'm', richText: doc({ type, ...(type === 'orderedList' && { attrs: { start: 1 } }), content: [{ type: 'listItem', content: [p(t('x'))] }] }) }))
  const ordered = svg(list('orderedList'))
  assert.equal(count(ordered, /data-text-outline-copy/g), 2); assert.equal(count(ordered, />1\.</g), 2); assert.equal(count(ordered, /data-text-marker/g), 1)
  assert.ok(ordered.lastIndexOf('data-text-outline-copy', ordered.indexOf('data-text-marker')) > 0, '数字在描边之上')
  assert.equal(count(svg(list('bulletList')), /data-text-outline-copy/g), 1)
})

test('下划线和删除线也有描边，画面上跟着那条规则，导出时是六份', () => {
  const at = marks => board(shape('a', 'arrow', { color: 'black', labelColor: 'black', font: 'sans', size: 'm', fill: 'none', end: { x: 300, y: 0 }, richText: doc(p(t('Line', ...marks))) }))
  // The letters and each line with an outline: in WebKit the line through has none.
  const counted = lines => { for (const [marks, outlined] of lines) {
    const xml = svg(at(marks)), struck = marks.includes('strike'), under = marks.some(mark => mark !== 'strike')
    assert.equal(count(xml, /data-text-outline-copy/g), outlined + 1, marks.join()); assert.equal(count(xml, /<use /g), 5 * (outlined + 1))
    assert.equal(count(xml, /data-text-underline=""/g), under ? 2 : 0)
    assert.equal(count(xml, /data-text-strike=""/g), struck ? 1 + (outlined > Number(under)) : 0)
  } }
  counted([[['underline'], 1], [['strike'], 0], [['link'], 1], [['underline', 'strike'], 1]])
  inChromium(() => counted([[['underline'], 1], [['strike'], 1], [['link'], 1], [['underline', 'strike'], 2]]))
  for (const marks of [['strike', 'highlight'], ['underline', 'highlight']]) assert.equal(count(svg(at(marks)), /data-text-outline-copy/g), 0)
  // What a tab leaves is not drawn at all.
  const tabbed = svg(board(shape('a', 'text', { color: 'black', font: 'sans', size: 'm', richText: doc(p(t('a\tb'))) })))
  assert.deepEqual([...tabbed.matchAll(/<tspan[^>]*>([^<]*)</g)].map(match => match[1]), ['a', 'a', 'b', 'b'])
})

test('投影永远落向屏幕正下方，五个角度等于旧版读数，父对象的旋转也算', () => {
  const near = '#00000029', far = '#0000001f'
  for (const [angle, [nx, ny, fx, fy]] of [[0, [0, 2, 0, 3]], [Math.PI / 4, [1.4142, 1.4142, 2.1213, 2.1213]], [Math.PI / 2, [2, 0, 3, 0]], [Math.PI, [0, -2, 0, -3]], [-Math.PI / 3, [-1.7321, 1, -2.5981, 1.5]]]) {
    assert.equal(cardShadow(angle), `${nx}px ${ny}px 4px ${near}, ${fx}px ${fy}px 6px ${far}`)
    assert.deepEqual(cardShadowBoxes({ w: 100, h: 50 }, angle), [{ x: nx - 4, y: ny - 4, w: 108, h: 58 }, { x: fx - 6, y: fy - 6, w: 112, h: 62 }])
    const xml = markup(ShadowSvg, { id: 'a', w: 100, h: 50, radius: 8, rotation: angle })
    assert.deepEqual([...xml.matchAll(/<rect ([^>]*)>/g)].map(match => match[1]), [['0.1608', 0], ['0.1216', 1]].map(([opacity, i]) => `width="100" height="50" rx="8" fill="#000000" fill-opacity="${opacity}" filter="url(#a-shadow-${i})"`))
    assert.deepEqual([...xml.matchAll(/<feOffset dx="([^"]+)" dy="([^"]+)"/g)].flatMap(match => [+match[1], +match[2]]), [nx, ny, fx, fy])
    // Room for what is blurred, where it lies and where it falls.
    const regions = [...xml.matchAll(/ x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)"><feGauss/g)].map(match => match.slice(1).map(Number))
    for (const [i, [x, y, room]] of [[nx, ny, 8], [fx, fy, 12]].entries()) for (const [low, size, at, length] of [[regions[i][0], regions[i][2], x, 100], [regions[i][1], regions[i][3], y, 50]]) assert.ok(low <= Math.min(0, at) - room && low + size >= Math.max(0, at) + length + room - 1e-9, `${angle} ${regions[i]}`)
    assert.deepEqual([...xml.matchAll(/stdDeviation="([^"]+)"/g)].map(match => match[1]), ['2', '3'])
  }
  const records = { 'shape:frame': { parentId: 'shape:group', rotation: .5 }, 'shape:group': { parentId: 'page:page', rotation: 1 } }, read = []
  assert.equal(pageRotation(id => { read.push(id); return records[id] }, { parentId: 'shape:frame', rotation: .25 }), 1.75)
  assert.deepEqual(read, ['shape:frame', 'shape:group'])
  assert.equal(pageRotation(() => undefined, { parentId: 'shape:gone', rotation: .25 }), .25)
  assert.deepEqual([alphaFill('#123456'), alphaFill('#12345680')], [{ fill: '#123456' }, { fill: '#123456', fillOpacity: .502 }])
})

test('外部嵌入和它的占位有卡片投影，生成的网页和影片的占位没有（#512），高亮里的字没有描边，代码也一样', () => {
  const scene = { store: { get: () => undefined } }, shown = (props, meta = {}) => markup(Embed, { theme: 'light', scene, shape: { id: 'shape:e', type: 'embed', parentId: 'page:page', rotation: .5, meta, props: { w: 300, h: 200, ...props } } })
  const external = shown({ url: 'https://www.youtube.com/watch?v=aaaaaaaaaaa' }), draft = shown({ url: 'https://gist.github.com/someone/0123456789abcdef0123456789abcdef' })
  assert.match(external, /^<iframe [^>]*data-external-service/); assert.match(draft, /data-content-placeholder/)
  for (const text of [external, draft]) assert.ok(text.includes(`box-shadow:${cardShadow(.5)}`), text)
  // #512: the board's own pages cast none, films their own (turning with them), and the rest a card's.
  const page = 'data:text/html,<p>a</p>', own = { cowartHtmlDraft: true }
  assert.equal(embedShadow({ type: 'bookmark', props: {}, meta: {} }), shadows.card)
  assert.equal(embedShadow({ type: 'embed', props: { url: 'https://example.invalid/' }, meta: {} }), shadows.card)
  assert.equal(embedShadow({ type: 'embed', props: { url: page }, meta: own }), null)
  assert.equal(embedShadow({ type: 'embed', props: { url: page }, meta: { ...own, cowartAiSlidesParentShapeId: 'shape:s' } }), null)
  assert.equal(embedShadow({ type: 'embed', props: { url: page }, meta: { ...own, cowartFilm: true } }), shadows.film)
  assert.equal(shadows.film.css(.5), `0px 10px 30px ${filmShadow}`); assert.equal(filmShadow, '#0f172a24')
  // What stands for one not yet there casts none, a film's as well.
  for (const meta of [own, { ...own, cowartFilm: true }]) {
    const waiting = shown({ url: page }, meta)
    assert.match(waiting, /data-content-placeholder/); assert.doesNotMatch(waiting, /box-shadow/)
  }
  const line = { size: 20, weight: 400 }
  for (const run of [{ text: 'a' }, { text: 'a', code: true }, { text: 'a', code: true, underline: true }, { text: 'a', link: 'https://example.invalid/', code: true }]) {
    const plain = formatLayers(run, line, 'sans'), marked = formatLayers({ ...run, highlight: true }, line, 'sans')
    assert.ok(plain.every(({ style }) => style.textShadow === undefined)); assert.deepEqual(marked.map(({ style }) => style.textShadow), plain.map((_, i) => i === plain.length - 1 ? 'none' : undefined))
  }
})

test('画框边线在外缘，任何缩放都是屏幕 1 像素，只靠变换跟着缩放；导出按原大画', () => {
  for (const theme of themes) for (const z of [.05, .25, 1, 2, 8]) {
    // The line is larger than the frame by one screen pixel on each side, and behind its body.
    assert.equal(markup(FrameBody, { props: { w: 220.5, h: 160 }, theme, camera: atom('camera', { x: 0, y: 0, z }) }),
      `<div data-frame-line="" style="position:absolute;left:0;top:0;width:1px;height:1px;background:${themeFrame[theme].stroke};transform-origin:0 0;transform:translate(${-1 / z}px, ${-1 / z}px) scale(${220.5 + 2 / z}, ${160 + 2 / z})"></div>`
      + `<svg width="220.5" height="160" overflow="visible" style="position:relative"><rect width="220.5" height="160" fill="${themeFrame[theme].fill}"></rect></svg>`)
    assert.deepEqual(frameRect({ w: 20, h: 10 }, theme).props, { x: -.5, y: -.5, width: 21, height: 11, fill: themeFrame[theme].fill, stroke: themeFrame[theme].stroke, strokeWidth: 1 })
  }
})

test('一个画板的所有画框线共用一次监听：平移不惊动它们，缩放各改一次，走了就不再改', () => {
  const camera = atom('camera', { x: 0, y: 0, z: 2 }), seen = [], listeners = () => camera.children.isEmpty
  const leave = ['a', 'b'].map(name => followZoom(camera, zoom => seen.push(`${name}${zoom}`)))
  assert.equal(seen.at(-1), 'b2'); seen.length = 0
  camera.set({ x: 50, y: 0, z: 2 }); assert.deepEqual(seen, [])
  camera.set({ x: 50, y: 0, z: 4 }); assert.deepEqual(seen.splice(0), ['a4', 'b4'])
  leave[0](); camera.set({ x: 0, y: 0, z: 1 }); assert.deepEqual(seen.splice(0), ['b1'])
  leave[1](); assert.equal(listeners(), true); camera.set({ x: 0, y: 0, z: 3 }); assert.deepEqual(seen, [])
  // A line that comes later learns where the zoom stands.
  const again = followZoom(camera, zoom => seen.push(zoom)); assert.equal(seen[0], 3); seen.length = 0
  camera.set({ x: 0, y: 0, z: 5 }); assert.deepEqual(seen, [5]); again()
})

test('缺图缺视频占位：1 宽的边画在里面，图标 15 见方居中，太小的框把它缩小；画面与导出是同一张图', () => {
  for (const kind of ['image', 'video']) for (const [w, height, size] of [[220, 160, 15], [24, 18, 15], [10, 30, 8], [30, 10, 8], [2, 2, 0], [1, 1, 0], [.5, .5, 0]]) {
    const page = markup(MediaPlaceholder, { kind, label: '说明', w, h: height }), exported = renderToStaticMarkup(exportPlaceholder(kind, { w, h: height }, 'dark'))
    assert.match(page, new RegExp(`^<svg role="img" aria-label="说明" data-media-placeholder="${kind}" width="${w}" height="${height}"`))
    const drawn = text => text.replace(/^<[^>]+>/, '').replace(/<\/\w+>$/, '').replace(/(fill|stroke)="(?!none)[^"]*"/g, '$1=""')
    assert.equal(drawn(page), drawn(exported))
    const icon = page.match(/<svg x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)"/)
    assert.deepEqual(icon ? icon.slice(1).map(Number) : 0, size ? [(w - size) / 2, (height - size) / 2, size, size] : 0)
    assert.ok(page.includes(`<rect x="0.5" y="0.5" width="${Math.max(0, w - 1)}" height="${Math.max(0, height - 1)}" fill="none"`))
    for (const theme of themes) { const { surface, border, ink } = placeholderPaints[theme], text = renderToStaticMarkup(exportPlaceholder(kind, { w, h: height }, theme)); assert.ok(text.includes(`fill="${surface}"`) && text.includes(`stroke="${border}"`) && text.includes(`stroke="${ink}"`) === size > 0, theme) }
    assert.match(page, /fill="var\(--color-placeholder-surface\)"/); assert.match(page, /stroke="var\(--color-placeholder-border\)"/)
  }
  assert.notEqual(markup(MediaPlaceholder, { kind: 'image', w: 50, h: 50 }).replace('image', ''), markup(MediaPlaceholder, { kind: 'video', w: 50, h: 50 }).replace('video', ''))
})

test('图片没有资源或没有地址就画占位，裁剪、圆形和翻转都不影响它', () => {
  const props = { w: 100, h: 80, assetId: null, altText: '', crop: null }, scene = asset => ({ store: { get: () => asset } })
  for (const [change, label] of [[{}, '图片不可用'], [{ altText: '一只猫' }, '一只猫'], [{ flipX: true, crop: { topLeft: { x: .2, y: .2 }, bottomRight: { x: .8, y: .8 }, isCircle: true } }, '图片不可用']])
    assert.equal(markup(ImageShape, { scene: scene(), props: { ...props, ...change } }), markup(MediaPlaceholder, { kind: 'image', label, w: 100, h: 80 }))
  for (const src of ['', null]) assert.match(markup(ImageShape, { scene: scene({ props: { src } }), props: { ...props, assetId: 'asset:a' } }), /data-media-placeholder="image"/)
  assert.doesNotMatch(markup(ImageShape, { scene: scene({ props: { src: 'data:image/png;base64,AA==' } }), props: { ...props, assetId: 'asset:a' } }), /placeholder/)
})

test('导出缺图缺视频时画占位，不再什么都不画', () => {
  const snapshot = board(shape('i', 'image', { w: 100, h: 80, assetId: null }), shape('v', 'video', { w: 100, h: 80, assetId: null }))
  const xml = serializeExportScene(createExportScene(snapshot), { width: 100, height: 100, bounds: { x: 0, y: 0, w: 100, h: 100 } }, { theme: 'light', media: new Map([['shape:i', null], ['shape:v', null]]), renderToStaticMarkup })
  for (const kind of ['image', 'video']) assert.ok(xml.includes(renderToStaticMarkup(exportPlaceholder(kind, { w: 100, h: 80 }, 'light'))), kind)
})

const card = ({ w = 300, h: height = 320, asset, blank } = {}) => markup(Bookmark, { theme: 'light', blank, shape: { id: 'shape:b', props: { w, h: height, url: 'https://example.invalid/a', assetId: asset ? 'asset:a' : null } }, scene: { store: { get: () => asset && { type: 'bookmark', props: asset } } } })
const image = 'data:image/png;base64,AA==', full = { title: '标题', description: '描述', image, favicon: image }

test('书签的图片区：有图画图，资料还没到画灰底，资料到了没有图就不留；矮卡片不留', () => {
  const area = text => text.match(/data-bookmark-preview="(\w+)"/)?.[1] ?? null
  assert.equal(area(card({ asset: full })), 'image'); assert.equal(area(card()), 'blank'); assert.equal(area(card({ asset: { ...full, image: '' } })), null); assert.equal(area(card({ asset: { ...full, image: '' }, blank: true })), 'blank')
  for (const height of [46, 101]) assert.equal(area(card({ h: height })), null)
  assert.equal(area(card({ h: 102 })), 'blank')
  // The tile that opens the address lies on a picture only.
  assert.equal(count(card({ asset: full }), /data-bookmark-tile/g), 1); assert.equal(count(card(), /data-bookmark-tile/g), 0)
  const [tile] = card({ asset: full }).match(/<a [^>]*data-bookmark-tile=""[^>]*>/)
  for (const part of ['href="https://example.invalid/a"', 'title="https://example.invalid/a"', 'aria-label="打开链接"', 'position:absolute;right:6px;top:6px;width:32px;height:32px;', 'border-radius:4px;background:#fcfcfc"']) assert.ok(tile.includes(part), part)
})

test('书签的边、圆角、投影和文字区', () => {
  const text = card({ asset: full })
  assert.match(text, /^<div data-bookmark="shape:b" style="width:300px;height:320px;box-sizing:border-box;[^"]*overflow:hidden;border:1px solid #ffffff;border-radius:6px;background:#fcfcfc;color:#2e2e2e;/)
  assert.ok(text.includes(`box-shadow:${cardShadow(0)}"`)); assert.match(text, /border-radius:4px 4px 0 0;box-shadow:inset 0 0 0 1px #e8e8e8/); assert.match(text, /border-bottom:1px solid #0000000b/)
  assert.match(text, /data-bookmark-copy="" style="[^"]*padding:12px;[^"]*background:#00000005"/)
  const rotated = markup(Bookmark, { theme: 'light', shape: { id: 'shape:b', parentId: 'shape:f', rotation: .5, typeName: 'shape', props: { w: 300, h: 320, url: 'https://example.invalid/', assetId: null } }, scene: { store: { get: id => id === 'shape:f' ? { typeName: 'shape', rotation: 1 } : undefined } } })
  assert.ok(rotated.includes(`box-shadow:${cardShadow(1.5)}"`))
})

test('没有图的书签不切半行：放得下几行描述就几行，标题一行放不下地址就让出地址', () => {
  const lines = (text, name) => Number(text.match(new RegExp(`data-bookmark-${name}="" style="[^"]*?-webkit-line-clamp:(\\d)`))?.[1] ?? 0)
  const none = { title: '标题', description: '描述', image: '', favicon: '' }
  const seen = height => { const text = card({ h: height, asset: none }); return [lines(text, 'title'), lines(text, 'description'), count(text, /data-bookmark-url/g)] }
  assert.deepEqual(seen(46), [1, 0, 0]); assert.deepEqual(seen(72), [1, 0, 0]); assert.deepEqual(seen(73), [1, 1, 1]); assert.deepEqual(seen(94), [1, 1, 1]); assert.deepEqual(seen(95), [2, 1, 1])
  assert.deepEqual(seen(101), [2, 1, 1]); assert.deepEqual(seen(117), [2, 2, 1]); assert.deepEqual(seen(135), [2, 3, 1]); assert.deepEqual(seen(400), [2, 3, 1])
  const bare = card({ h: 46, asset: { title: '', description: '', image: '', favicon: '' } })
  assert.equal(count(bare, /data-bookmark-url/g), 1); assert.match(bare, /justify-content:center/)
  assert.equal(count(card({ h: 30, asset: { title: '', description: '', image: '', favicon: '' } }), /data-bookmark-url/g), 1)
  assert.match(card({ h: 400, asset: none }), /flex-flow:column wrap/); assert.match(bare, /margin-top:0/)
})

test('有图的书签：图片区放得下底片才留，地址总在，描述按剩下的高度画', () => {
  const lines = (text, name) => Number(text.match(new RegExp(`data-bookmark-${name}="" style="[^"]*?-webkit-line-clamp:(\\d)`))?.[1] ?? 0)
  const seen = (height, asset = full) => { const text = card({ h: height, asset }); return [lines(text, 'title'), lines(text, 'description'), count(text, /data-bookmark-url/g), count(text, /data-bookmark-preview/g), text.match(/margin-top:(\w+)/g)?.at(-1).slice(11)] }
  // 26 of the card, 17 of the address, 29.6 of the title; 44 for the tile and its edges.
  assert.deepEqual(seen(116), [2, 1, 1, 0, 'auto']); assert.deepEqual(seen(117), [1, 0, 1, 1, '0'])
  assert.deepEqual(seen(138), [1, 0, 1, 1, '0']); assert.deepEqual(seen(139), [2, 0, 1, 1, '0'])
  assert.deepEqual(seen(172), [2, 0, 1, 1, '0']); assert.deepEqual(seen(173), [2, 1, 1, 1, '8px']); assert.deepEqual(seen(191), [2, 2, 1, 1, '8px']); assert.deepEqual(seen(209), [2, 3, 1, 1, '8px']); assert.deepEqual(seen(500), [2, 3, 1, 1, '8px'])
  assert.deepEqual(seen(172, { ...full, description: '' }), [2, 0, 1, 1, '0']); assert.deepEqual(seen(500, { ...full, description: '' }), [2, 0, 1, 1, '0'])
  const bare = { title: '', description: '', image, favicon: image }
  assert.deepEqual(seen(86, bare).slice(3), [0, '0']); assert.deepEqual(seen(87, bare).slice(3), [1, '0'])
  // The grey place has the height of the picture, and it is grey.
  assert.ok(card().includes(`border-bottom:1px solid ${cardPaints.light.muted};background:${cardPaints.light.muted}`)); assert.ok(!card({ asset: full }).includes(`;background:${cardPaints.light.muted}`))
})

test('书签导出直接画：底、边、图片区、底片、图标和逐行的字，省略号单独放', () => {
  const layout = { lang: 'zh-CN', area: { x: 1, y: 1, right: 299, bottom: 200, kind: 'image' }, copy: { x: 1, y: 200, right: 299, bottom: 319 }, tile: { x: 260, y: 8, right: 292, bottom: 40 },
    icons: [{ kind: 'link', x: 269, y: 17, right: 284, bottom: 32 }, { kind: 'favicon', x: 13, y: 290, right: 29, bottom: 306 }],
    texts: [{ x: 13, y: 230, size: 16, weight: '700', family: 'Inter, sans-serif', text: '标题' }, { x: 13.5, y: 260, size: 12, weight: '400', family: 'Inter, sans-serif', text: 'cut', ellipsis: 40.25 }] }
  const draw = value => renderToStaticMarkup(exportBookmark(value, { w: 300, h: 320 }, 'id', 'light')), xml = draw({ layout, image, favicon: image })
  assert.match(xml, /^<g data-bookmark="" lang="zh-CN"><rect width="300" height="320" rx="6" fill="#fcfcfc"><\/rect><path d="[^"]+" fill-rule="evenodd" fill="#ffffff">/)
  assert.match(xml, /<clipPath id="id-card"><rect x="1" y="1" width="298" height="318" rx="5">/)
  assert.ok(xml.includes(`<image href="${image}" x="1" y="1" width="298" height="198" preserveAspectRatio="xMidYMid slice">`))
  assert.ok(xml.includes('<rect x="1" y="199" width="298" height="1" fill="#000000" fill-opacity="0.0431">')); assert.ok(xml.includes('<rect x="260" y="8" width="32" height="32" rx="4" fill="#fcfcfc">')); assert.ok(xml.includes('<rect x="1" y="200" width="298" height="119" fill="#000000" fill-opacity="0.0196">'))
  assert.ok(xml.includes(`<image href="${image}" x="13" y="290" width="16" height="16" preserveAspectRatio="none">`)); assert.match(xml, /<svg data-bookmark-link-icon="" width="15" height="15"[^>]*stroke="#2e2e2e"[^>]*x="269" y="17"/)
  assert.match(xml, /<text x="13" y="230" font-size="16" font-weight="700" font-family="Inter, sans-serif" fill="#2e2e2e" style="white-space:pre[^"]*">标题<\/text>/)
  assert.match(xml, /<text x="13\.5" y="260" [^>]*>cut<tspan x="40\.25">…<\/tspan><\/text>/)
  assert.doesNotMatch(xml, /foreignObject|href="http/)
  const r = (x, y, right, bottom, a, b) => `M${x + a},${y}H${right - a}A${a},${a} 0 0 1 ${right},${y + a}V${bottom - b}A${b},${b} 0 0 1 ${right - b},${bottom}H${x + b}A${b},${b} 0 0 1 ${x},${bottom - b}V${y + a}A${a},${a} 0 0 1 ${x + a},${y}Z`
  assert.deepEqual([...xml.matchAll(/<path d="([^"]+)" fill-rule="evenodd" fill="([^"]+)"/g)].map(match => match.slice(1)), [[r(0, 0, 300, 320, 6, 6) + r(1, 1, 299, 319, 5, 5), cardPaints.light.border], [r(1, 1, 299, 200, 4, 0) + r(2, 2, 298, 199, 3, 0), cardPaints.light.line]])
  assert.match(xml, /<g clip-path="url\(#id-card\)"><path/); assert.equal(count(xml, /text-spacing-trim:space-all;text-autospace:no-autospace/g), 2)
  const dark = renderToStaticMarkup(exportBookmark({ layout }, { w: 300, h: 320 }, 'id', 'dark'))
  for (const name of ['background', 'border', 'line', 'ink']) assert.ok(dark.includes(`="${cardPaints.dark[name].slice(0, 7)}"`), name)
  assert.ok(!dark.includes(cardPaints.light.background) && !dark.includes(cardPaints.light.ink))
  // An icon that did not decode gives way to the plain one; no picture, no area.
  assert.equal(count(draw({ layout }), /data-bookmark-link-icon/g), 2); assert.equal(count(draw({ layout }), /<image/g), 0)
  const bare = draw({ layout: { copy: layout.copy, icons: [], texts: [] } }); assert.equal(count(bare, /<path/g), 1); assert.equal(count(bare, /<rect/g), 3)
  assert.equal(count(draw({ layout: { ...layout, area: { ...layout.area, kind: 'blank' } } }), /<rect x="1" y="1" width="298" height="199" fill="#000000" fill-opacity="0\.0431">/g), 1)
})

test('按墨迹导出时留出投影的位置，旋转后跟着走，被画框裁掉的不算；生成的网页不留，影片留它自己的（#512）', () => {
  const props = { w: 100, h: 80, url: 'https://example.invalid/', assetId: null }, bounds = (...commands) => exportBounds(createExportScene(board(...commands)))
  const round = box => Object.fromEntries(Object.entries(box).map(([key, value]) => [key, +value.toFixed(6)]))
  for (const [type, rest] of [['bookmark', props], ['embed', { w: 100, h: 80, url: 'https://example.invalid/' }]]) {
    assert.deepEqual(bounds(put('a', type, rest)), { x: -6, y: -3, w: 112, h: 92 }, type)
    // Turned upside down around its corner, the shadow still falls downwards.
    assert.deepEqual(round(bounds(put('a', type, rest, { x: 100, y: 80, rotation: Math.PI }))), { x: -6, y: -3, w: 112, h: 92 }, type)
    const inside = board(shape('f', 'frame', { w: 50, h: 50 }), put('a', type, rest, { parentId: 'shape:f' }))
    const scene = createExportScene(inside, { ids: ['shape:a'] })
    assert.deepEqual(exportBounds(scene), { x: 0, y: 0, w: 50, h: 50 }, type)
  }
  // #512: a page of the board's own is just itself; a film's shadow falls 10 and spreads 30, and turns with it.
  const page = { w: 100, h: 80, url: 'data:text/html,<p>a</p>' }, own = { cowartHtmlDraft: true }
  assert.deepEqual(bounds(put('a', 'embed', page, { meta: own })), { x: 0, y: 0, w: 100, h: 80 })
  const film = { meta: { ...own, cowartFilm: true } }
  assert.deepEqual(bounds(put('a', 'embed', page, film)), { x: -30, y: -20, w: 160, h: 140 })
  assert.deepEqual(round(bounds(put('a', 'embed', page, { ...film, x: 100, y: 80, rotation: Math.PI }))), { x: -30, y: -40, w: 160, h: 140 })
})

test('按墨迹导出时，正文四周留出描边，跟着正文自己的倍率；几何量法不算它', () => {
  for (const scale of [1, 2.5]) {
    const scene = createExportScene(board(shape('a', 'text', { color: 'black', font: 'sans', size: 'm', scale, richText: doc(p(t('Ink'))) }))), box = exportBounds(scene, 'geometry'), ink = exportBounds(scene)
    assert.deepEqual(ink, { x: box.x - scale, y: box.y - scale, w: box.w + scale * 2, h: box.h + scale * 2 })
  }
})

test('导出的嵌入和书签：投影在最下面，跟着对象在画板上的角度；嵌入的截图裁成圆角；生成的网页不画投影，影片画它自己的（#512）', () => {
  const group = { id: 'shape:g', typeName: 'shape', type: 'group', parentId: 'page:page', index: 'a1', x: 0, y: 0, rotation: 0, isLocked: false, opacity: 1, meta: {}, props: {} }
  const layout = { copy: { x: 1, y: 1, right: 99, bottom: 79 }, icons: [], texts: [] }
  for (const turn of [0, 1]) for (const [type, radius, media] of [['embed', 8, image], ['bookmark', 6, { layout }]]) {
    // An outside page: an address nothing takes would be drawn as a card (#274).
    const address = type === 'embed' ? 'https://www.youtube.com/watch?v=aaaaaaaaaaa' : 'https://example.invalid/'
    const props = { w: 100, h: 80, url: address, ...(type === 'bookmark' && { assetId: null }) }
    const snapshot = board({ type: 'put', record: { ...group, rotation: turn } }, put('a', type, props, { parentId: 'shape:g', rotation: .5 }))
    const xml = serializeExportScene(createExportScene(snapshot), { width: 100, height: 100, bounds: { x: 0, y: 0, w: 100, h: 100 } }, { theme: 'light', media: new Map([['shape:a', media]]), renderToStaticMarkup })
    const shadow = markup(ShadowSvg, { id: 'sa', w: 100, h: 80, radius, rotation: turn + .5 })
    assert.ok(xml.includes(shadow), type); assert.ok(xml.indexOf(shadow) < xml.indexOf(type === 'embed' ? '<image' : 'data-bookmark'))
    if (type === 'embed') assert.ok(xml.includes('<clipPath id="corners-sa"><rect width="100" height="80" rx="8"></rect></clipPath><g clip-path="url(#corners-sa)"><svg'), xml)
  }
  // #512: a page of the board's own draws none; a film its own, under it, the same at any angle.
  const own = (meta, rotation) => {
    const snapshot = board(put('a', 'embed', { w: 100, h: 80, url: 'data:text/html,<p>a</p>' }, { rotation, meta: { cowartHtmlDraft: true, ...meta } }))
    return serializeExportScene(createExportScene(snapshot), { width: 100, height: 100, bounds: { x: 0, y: 0, w: 100, h: 100 } },
      { theme: 'light', media: new Map([['shape:a', image]]), renderToStaticMarkup })
  }
  assert.doesNotMatch(own({}, 0), /data-card-shadow|data-film-shadow|filter/)
  const filmShadowSvg = markup(shadows.film.Svg, { id: 'sa', w: 100, h: 80, radius: 8 })
  assert.match(filmShadowSvg, /^<g data-film-shadow=""><filter id="sa-film-shadow" [^>]*>/)
  assert.ok(filmShadowSvg.includes('<feGaussianBlur stdDeviation="15"></feGaussianBlur><feOffset dx="0" dy="10">'), filmShadowSvg)
  assert.ok(filmShadowSvg.includes('<rect width="100" height="80" rx="8" fill="#0f172a" fill-opacity="0.1412" filter="url(#sa-film-shadow)">'), filmShadowSvg)
  for (const turn of [0, 1]) {
    const xml = own({ cowartFilm: true }, turn)
    assert.ok(xml.includes(filmShadowSvg), xml); assert.ok(xml.indexOf(filmShadowSvg) < xml.indexOf('<image'))
    assert.doesNotMatch(xml, /data-card-shadow/)
  }
})

test('吸附点用自己的蓝，不再借用界面主色；裁剪框不在页面元素上', () => {
  const bounds = { x: 0, y: 0, w: 10, h: 10 }
  const show = item => markup(CanvasOverlays, { camera: atom('camera', { x: 0, y: 0, z: 1 }), overlays: atom('items', checkedOverlays([item])) })
  const snap = show({ kind: 'snap', bounds, handles: [{ id: 'a', kind: 'vertex', x: 0, y: 0 }] })
  assert.match(snap, /var\(--color-overlay-selection\)/); assert.doesNotMatch(snap, /--color-primary/)
  assert.doesNotMatch(show({ kind: 'crop', bounds, image: { src: 'data:,', x: 0, y: 0, w: 10, h: 10 }, handles: [{ id: 'top', kind: 'resize', x: 5, y: 0 }] }), /--color-overlay-selection|data-(crop|selection)-handle/)
})

test('便签导出带着画面的投影：两层在纸下、内阴影在纸上，范围包进投影，跟着倍率（#274）', () => {
  // The page's shadow is what the legacy board showed on 2026-11-25; the export draws the same layers.
  assert.equal(noteShadow, `0 4px 5px -5px ${NOTE_SHADOW.near}, 0 11px 13px -10px ${NOTE_SHADOW.far}, 0 48px 10px -10px ${NOTE_SHADOW.inset} inset`)
  // Each layer reaches as far as its blur past the paper moved down and shrunk by its spread.
  assert.deepEqual(noteShadowReach(200, 200), { x: -3, y: 0, w: 206, h: 214 })
  for (const scale of [1, 1.5]) {
    const snapshot = board(shape('n', 'note', { color: 'yellow', scale, richText: doc(p()) })), xml = svg(snapshot)
    assert.deepEqual(exportBounds(createExportScene(snapshot)), { x: -3 * scale, y: 0, w: 206 * scale, h: 214 * scale }, `${scale}`)
    const paper = xml.indexOf(`fill="${colorPaint({ color: 'yellow' }, 'light').note}"`)
    const under = xml.indexOf('id="sn-note-shadow-0"'), on = xml.indexOf('id="sn-note-inset"')
    assert.ok(under >= 0 && under < paper && paper < on, xml)
    assert.match(xml, /<filter id="sn-note-shadow-1" filterUnits="userSpaceOnUse"[^>]*><feGaussianBlur stdDeviation="6.5">/)
    assert.match(xml, /<rect x="10" y="21" width="180" height="180" rx="0" fill="rgb\(15,23,31\)" fill-opacity="0.4" filter="url\(#sn-note-shadow-1\)">/)
    assert.match(xml, new RegExp(`<g transform="scale\\(${scale}\\)">`))
  }
})

test('画框标题导出：按画面量好的每行写出，切在省略号前，空格原样保留（#274）', () => {
  const draw = lines => renderToStaticMarkup(h('svg', null, exportFrameTitle({ width: 96, lines }, 'sf', 'light')))
  const whole = draw([{ x: 6, y: 16, text: 'two  spaces' }])
  assert.match(whole, /^<svg><svg x="-7" y="-28" width="96" height="28" overflow="hidden"><rect width="96" height="24" rx="4" fill="#f9fafb"><\/rect>/)
  assert.match(whole, /<text [^>]*x="6" y="16"[^>]*>two  spaces<\/text>/); assert.match(whole, /xml:space="preserve"/); assert.doesNotMatch(whole, /clipPath|…/)
  const cut = draw([{ x: 6, y: 9, text: 'line one is long', cut: 70.5 }, { x: 6, y: 24, text: 'two' }])
  assert.match(cut, /<clipPath id="sf-title-0"><rect width="70.5" height="28"><\/rect><\/clipPath>/)
  assert.match(cut, /<g clip-path="url\(#sf-title-0\)"><text [^>]*>line one is long<\/text><\/g>/)
  assert.match(cut, /<text [^>]*x="70.5" y="9"[^>]*>…<\/text>/); assert.equal(cut.match(/…/g).length, 1)
  assert.match(cut, /<text [^>]*x="6" y="24"[^>]*>two<\/text>/)
})
