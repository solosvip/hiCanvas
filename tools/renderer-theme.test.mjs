import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { atom } from '@tldraw/state'
import { b64Vecs, DefaultColorStyle } from '@tldraw/tlschema'
import { createCanvasSnapshot, createCanvasStore } from '../model/index.js'
import { executeCanvasCommands } from '../engine/index.js'
import { renderCanvasExport } from '../renderer/index.js'
import { createScene } from '../renderer/scene.js'
import { CanvasWorld } from '../renderer/shapes.js'
import { ThemeProvider } from '../renderer/theme.js'
import { cardPaint, checkedTheme, colorPaint, framePaint, highlighterPaint, notePaint } from '../renderer/palette.js'
import { exportShape } from '../renderer/export-shapes.js'
import { exportPlaceholder } from '../renderer/media-placeholder.js'
import { exportBookmark } from '../renderer/export-bookmark.js'
import { Bookmark } from '../renderer/bookmark.js'
import { themeBoard, themeCard, themeFrame, themePaper, themePlaceholder, themeReadings } from './renderer-preview/theme-readings.js'

const unknownTheme = { code: 'theme', detail: /^The theme must be light or dark\./ }

// The store coalesces its notifications into frames.
globalThis.requestAnimationFrame = callback => setTimeout(callback, 0)
const themes = ['light', 'dark'], rows = themeReadings, paper = themePaper
const p = (...content) => ({ type: 'paragraph', content }), t = (text, ...marks) => ({ type: 'text', text, marks: marks.map(type => ({ type, ...(type === 'link' && { attrs: { href: 'https://example.invalid/' } }) })) })
const doc = (...content) => ({ type: 'doc', content })
const shape = (id, shapeType, props, rest) => ({ type: 'create_shape', id: `shape:${id}`, shapeType, props, ...rest })
const ink = (id, type, props) => ({ type: 'put', record: { id: `shape:${id}`, typeName: 'shape', type, parentId: 'page:page', index: 'a1', x: 0, y: 0, rotation: 0, isLocked: false, opacity: 1, meta: {},
  props: { size: 'm', scale: 1, scaleX: 1, scaleY: 1, isPen: false, isComplete: true, segments: [{ type: 'free', path: b64Vecs.encodePoints([{ x: 0, y: 0, z: .5 }, { x: 40, y: 30, z: .5 }, { x: 90, y: 0, z: .5 }]) }], ...(type === 'draw' && { dash: 'draw', fill: 'none', isClosed: false }), ...props } } })
const board = (...commands) => executeCanvasCommands(createCanvasSnapshot(), commands).snapshot
const readAsset = async url => ({ bytes: new Uint8Array(await readFile(url)), type: 'font/woff2' })
const picture = async (snapshot, options) => new TextDecoder().decode((await renderCanvasExport(snapshot, { format: 'svg', readAsset, ...options })).bytes).replace(/<style>[^]*?<\/style>/, '')
function page(snapshot, theme) {
  const store = createCanvasStore()
  store.loadStoreSnapshot(snapshot)
  const scene = createScene(store)
  scene.eraserPreview = { read: () => false, opacity: (_id, value) => value }
  try { return renderToStaticMarkup(h(ThemeProvider, { theme: atom('theme', theme) }, h(CanvasWorld, { scene, camera: atom('theme camera', { x: 0, y: 0, z: 1 }) }))) } finally { scene.dispose() }
}
// Letters outside notes have an outline in the board colour. On the page that is a
// rule for all of them (renderer-details.test.mjs), in an export copies of each.
// A picture copies the outline of its letters, and so does an arrow label on a WebKit
// page; the rest of a page has it as a text shadow.
const outlined = (name, theme, arrowLabel) => name === '导出' || arrowLabel ? [themeBoard[theme]] : []
// Both painters: what the page shows and what an export holds.
const painters = { '画面': (snapshot, theme) => page(snapshot, theme), '导出': (snapshot, theme) => picture(snapshot, { theme }) }
const colors = markup => new Set([...markup.matchAll(/#[0-9a-f]{6}\b/g)].map(match => match[0]))

test('两套各十三色的描边、四种填充、图案、便签和荧光笔，画面与导出都等于旧版读数', async () => {
  for (const theme of themes) for (const row of rows(theme)) {
    const { color, ink: stroke, solid, lined, pattern, note, highlighter } = row, where = `${theme} ${color}`
    const geo = fill => board(shape('a', 'geo', { color, labelColor: color, fill, dash: 'solid', w: 100, h: 80 }))
    for (const [name, paint] of Object.entries(painters)) {
      for (const [fill, expected] of [['none', [stroke]], ['solid', [stroke, solid]], ['semi', [stroke, paper[theme]]], ['fill', [stroke]], ['lined-fill', [stroke, lined]], ['pattern', [stroke, paper[theme], pattern]]]) {
        const markup = await paint(geo(fill), theme)
        assert.deepEqual(colors(markup), new Set(expected), `${name} ${where} ${fill}`)
        assert.match(markup, new RegExp(`data-geo-outline="" [^>]*fill="${fill === 'none' ? 'none' : fill === 'pattern' ? 'url' : expected.at(-1)}`), `${name} ${where} ${fill}`)
        if (fill === 'pattern') { assert.match(markup, new RegExp(`<rect [^>]*fill="${paper[theme]}"`)); assert.match(markup, new RegExp(`stroke="${pattern}"`)) }
      }
      assert.ok((await paint(board(shape('n', 'note', { color, labelColor: 'black', richText: doc(p()) })), theme)).includes(note), `${name} ${where} 便签`)
      const marker = await paint(board(ink('h', 'highlight', { color })), theme)
      assert.deepEqual(colors(marker), new Set([highlighter]), `${name} ${where} 荧光笔`); assert.match(marker, /opacity="0?\.82"/); assert.match(marker, /opacity="0?\.35"/)
    }
  }
})

// The palette lists its colours itself, without the schema package (#441): the same thirteen.
test('调色表的十三色正是数据层的十三色，两套主题都全；不认识的颜色按黑色画', () => {
  for (const theme of themes) {
    // Each its own paint, none fallen back to black: the palette has every one of them.
    const paints = new Set(DefaultColorStyle.values.map(color => colorPaint({ color }, theme)))
    assert.equal(paints.size, DefaultColorStyle.values.length, theme)
    assert.equal(colorPaint({ color: 'nonsense' }, theme), colorPaint({ color: 'black' }, theme))
  }
})

test('笔迹、线条、箭头、正文、几何标签和箭头标签都按主题取色', async () => {
  const points = { a1: { id: 'a1', index: 'a1', x: 0, y: 0 }, a2: { id: 'a2', index: 'a2', x: 90, y: 0 } }
  for (const theme of themes) for (const { color, ink: expected } of rows(theme)) {
    const snapshot = board(
      ink('draw', 'draw', { color }),
      shape('line', 'line', { color, dash: 'solid', points }, { y: 100 }),
      shape('text', 'text', { color, richText: doc(p(t('Text'))) }, { y: 200 }),
      shape('arrow', 'arrow', { color, labelColor: color, fill: 'none', end: { x: 200, y: 0 }, richText: doc(p(t('Arrow'))) }, { y: 300 }),
      shape('geo', 'geo', { color, labelColor: color, fill: 'none', dash: 'solid', w: 120, h: 80, richText: doc(p(t('Label'))) }, { y: 400 }))
    for (const [name, paint] of Object.entries(painters)) {
      assert.deepEqual(colors(await paint(snapshot, theme)), new Set([expected, ...outlined(name, theme, true)]), `${name} ${theme} ${color}`)
    }
  }
})

test('标签颜色和图形颜色分开取；便签的黑字浅色是纯黑、深色是浅灰，其他色与正文同色', async () => {
  for (const theme of themes) {
    const inks = Object.fromEntries(rows(theme).map(row => [row.color, row.ink])), black = { light: '#000000', dark: '#f2f2f2' }[theme]
    const arrow = board(shape('arrow', 'arrow', { color: 'red', labelColor: 'blue', fill: 'none', end: { x: 200, y: 0 }, richText: doc(p(t('Label'))) }))
    const geo = board(shape('geo', 'geo', { color: 'red', labelColor: 'blue', fill: 'none', dash: 'solid', richText: doc(p(t('Label'))) }))
    const note = labelColor => board(shape('note', 'note', { color: 'blue', labelColor, richText: doc(p(t('Note'))) }))
    for (const [name, paint] of Object.entries(painters)) {
      for (const labelled of [geo, arrow]) {
        const drawn = colors(await paint(labelled, theme))
        assert.deepEqual(drawn, new Set([inks.red, inks.blue, ...outlined(name, theme, labelled === arrow)]), `${name} ${theme}`)
      }
      assert.ok((await paint(note('black'), theme)).includes(black), `${name} ${theme} 黑`)
      // Orange has an ink of its own in each theme.
      const orange = await paint(note('orange'), theme)
      assert.ok(orange.includes(inks.orange) && !orange.includes(black), `${name} ${theme} 橙`)
    }
  }
})

test('便签署名跟随主题，六成不透明', async () => {
  for (const [theme, ink] of [['light', '#000000'], ['dark', '#f2f2f2']]) {
    const snapshot = board(shape('note', 'note', { color: 'blue', labelColor: 'violet', richText: doc(p(t('Note'))), textFirstEditedBy: 'author' }))
    snapshot.store['user:author'] = { id: 'user:author', typeName: 'user', name: 'Synthetic Author', color: '#FF802B', imageUrl: '', meta: {} }
    for (const [name, paint] of Object.entries(painters)) {
      const [tag] = (await paint(snapshot, theme)).match(/<[^<]*>Synthetic</)
      assert.ok(tag.includes(ink) && /opacity[=:]"?0?\.6/.test(tag), `${name} ${theme} ${tag}`)
    }
  }
})

test('文字高亮底色分两套，链接色两套相同', async () => {
  for (const [theme, mark, other] of [['light', '#fddd00', '#d1b500'], ['dark', '#d1b500', '#fddd00']]) {
    // Left to right is laid out by the browser, right to left group by group.
    for (const text of ['Marked', 'שלום']) for (const [name, paint] of Object.entries(painters)) {
      const found = colors(await paint(board(shape('text', 'text', { color: 'black', richText: doc(p(t(text, 'highlight'), t(' '), t('link', 'link'))) })), theme))
      assert.ok(found.has(mark) && !found.has(other), `${name} ${theme} ${text}`); assert.ok(found.has('#3182ed'), `${name} ${theme} 链接`)
      for (const [type, props] of [['note', { color: 'blue', labelColor: 'black' }], ['geo', { color: 'black', labelColor: 'black' }], ['arrow', { color: 'black', labelColor: 'black', end: { x: 300, y: 0 } }]]) {
        const label = colors(await paint(board(shape('label', type, { ...props, richText: doc(p(t(text, 'highlight'))) })), theme))
        assert.ok(label.has(mark) && !label.has(other), `${name} ${theme} ${type} ${text}`)
      }
    }
  }
})

test('画框的底、边线和标题只随主题，不随画框颜色', () => {
  for (const theme of themes) {
    assert.deepEqual({ ...framePaint(theme) }, themeFrame[theme])
    for (const color of ['black', 'red']) {
      const frame = board(shape('frame', 'frame', { w: 100, h: 80, color, name: 'Frame' })), { document } = globalThis
      // The title as measured in the browser while the export is prepared.
      const media = new Map([['shape:frame', { width: 47, lines: [{ x: 6, y: 16, text: 'Frame' }] }]])
      const markup = renderToStaticMarkup(h('svg', null, exportShape(frame.store['shape:frame'], { scene: { records: frame.store }, media, theme })))
      assert.deepEqual(colors(markup), new Set(Object.values(themeFrame[theme])), `${theme} ${color}`)
      // The page measures its title with the browser's letters.
      globalThis.document = { body: { append() {} }, createElement: () => ({ style: {}, getBoundingClientRect: () => ({ width: 30 }), remove() {} }) }
      try {
        const { fill, stroke, title, titleBackground } = themeFrame[theme], shown = page(frame, theme)
        assert.deepEqual(colors(shown), new Set([fill, stroke, title, titleBackground]), `画面 ${theme} ${color}`)
        assert.match(shown, new RegExp(`data-frame-line="" [^>]*background:${stroke};.*<rect width="100" height="80" fill="${fill}">`))
      } finally { if (document) globalThis.document = document; else delete globalThis.document }
    }
  }
})

test('书签卡片在画面和导出里都带着自己的颜色，不依赖页面令牌；缺图缺视频占位也分两套', () => {
  const layout = { area: { x: 1, y: 1, right: 299, bottom: 200, kind: 'blank' }, copy: { x: 1, y: 200, right: 299, bottom: 319 }, tile: { x: 260, y: 8, right: 292, bottom: 40 }, icons: [{ kind: 'link', x: 10, y: 10, right: 25, bottom: 25 }], texts: [{ x: 13, y: 230, size: 12, weight: '400', family: 'sans-serif', text: 'a' }] }
  const opaque = color => color.slice(0, 7)
  for (const theme of themes) {
    const { background, border, ink, line, muted, copy } = themeCard[theme], all = [background, border, ink, line, muted, copy]
    assert.deepEqual({ ...cardPaint(theme) }, { background, border, ink, line, muted, copy })
    const markup = renderToStaticMarkup(h(Bookmark, { shape: { id: 'shape:b', props: { w: 300, h: 320, url: 'https://example.invalid/', assetId: null } }, scene: { store: { get: () => null } }, theme }))
    assert.deepEqual(new Set(markup.replace(/box-shadow:0px[^;"]*/, '').match(/#[0-9a-f]{6,8}\b/g)), new Set(all)); assert.doesNotMatch(markup, /var\(--color/)
    assert.deepEqual(colors(renderToStaticMarkup(exportBookmark({ layout }, { w: 300, h: 320 }, 'b', theme))), new Set(all.map(opaque)))
    const { surface, border: edge, ink: sign } = themePlaceholder[theme]
    for (const kind of ['image', 'video']) assert.deepEqual(colors(renderToStaticMarkup(exportPlaceholder(kind, { w: 100, h: 80 }, theme))), new Set([surface, edge, sign]))
  }
})

test('没说主题的导出是浅色；板底色随主题，也可以给普通颜色或不要底', async () => {
  const snapshot = board(shape('a', 'geo', { color: 'black', fill: 'solid', dash: 'solid' })), before = structuredClone(snapshot)
  assert.equal(await picture(snapshot), await picture(snapshot, { theme: 'light' }))
  assert.notEqual(await picture(snapshot), await picture(snapshot, { theme: 'dark' }))
  const ground = async options => (await picture(snapshot, options)).match(/<\/defs>(?:<rect [^>]*fill="([^"]+)")?/)[1] ?? null
  assert.equal(await ground({ background: 'board' }), '#f9fafb'); assert.equal(await ground({ theme: 'dark', background: 'board' }), '#101011')
  assert.equal(await ground({ theme: 'dark', background: 'white' }), 'white'); assert.equal(await ground({ theme: 'dark', background: null }), null); assert.equal(await ground({ theme: 'dark' }), null)
  assert.deepEqual(snapshot, before)
})

test('主题缺了或不认得时报错，不会悄悄画成浅色', async () => {
  for (const theme of [undefined, null, '', 'system', 'toString', '__proto__']) {
    assert.throws(() => checkedTheme(theme), unknownTheme); assert.throws(() => colorPaint({ color: 'red' }, theme), unknownTheme)
    for (const paint of [highlighterPaint.bind(null, { color: 'red' }), notePaint, framePaint, cardPaint]) assert.throws(() => paint(theme), unknownTheme)
  }
  const snapshot = board(shape('a', 'geo', { color: 'black' }))
  assert.throws(() => page(snapshot, null), unknownTheme)
  await assert.rejects(renderCanvasExport(snapshot, { format: 'svg', theme: 'system' }), unknownTheme)
})

test('不认得的颜色两套都回退：图形用黑色，荧光笔用黄色', () => {
  for (const theme of themes) for (const color of [undefined, 'unknown', 'constructor', '__proto__']) {
    assert.equal(colorPaint({ color }, theme), colorPaint({ color: 'black' }, theme)); assert.equal(highlighterPaint({ color }, theme), highlighterPaint({ color: 'yellow' }, theme))
  }
})
