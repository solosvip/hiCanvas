import { getIndexAbove } from '@tldraw/utils'
import { createCanvasSnapshot } from '../../model/index.js'
import { executeCanvasCommands } from '../../engine/index.js'

const t = (text, ...marks) => ({ type: 'text', text, marks: marks.map(type => ({ type, ...(type === 'link' && { attrs: { href: 'https://example.invalid/' } }) })) })
const doc = (...content) => ({ type: 'doc', content }), p = (...content) => ({ type: 'paragraph', content }), item = (...content) => ({ type: 'listItem', content })
const picture = (w, h, color) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="${color}"/></svg>`)}`
export const detailsPicture = '#cc0000', detailsIcon = '#00aa00'
const image = picture(300, 200, detailsPicture), favicon = picture(16, 16, detailsIcon)
const long = 'A description of the page that goes on for a while, so that it takes more than three lines of the card at the least, and then some more words to cut off.'

// The same objects as on the legacy board whose pixels were read on 2026-11-30.
// Every place is a whole pixel, so what is read is the paint and not its blur.
export function createDetailsFixture(name = 'frames') {
  const commands = []
  let index = 'a1'
  const shape = (id, shapeType, x, y, props, rest) => commands.push({ type: 'create_shape', id: `shape:${id}`, shapeType, x, y, props, ...rest })
  const put = (id, type, x, y, props, rest) => commands.push({ type: 'put', record: { id: `shape:${id}`, typeName: 'shape', type, parentId: 'page:page', index: index = getIndexAbove(index), x, y, rotation: 0, isLocked: false, opacity: 1, meta: {}, props, ...rest } })
  const asset = (id, props) => commands.push({ type: 'put', record: { id: `asset:${id}`, typeName: 'asset', type: 'bookmark', meta: {}, props: { src: 'https://example.invalid/', title: '', description: '', image: '', favicon: '', ...props } } })
  const card = (id, x, y, h, assetId, { w = 300, ...rest } = {}) => put(id, 'bookmark', x, y, { w, h, url: 'https://example.invalid/a', assetId: assetId ? `asset:${assetId}` : null }, rest)
  const media = (id, type, x, y, w, h, props, rest) => put(id, type, x, y, { w, h, playing: false, url: '', assetId: null, altText: '', ...(type === 'image' ? { crop: null, flipX: false, flipY: false } : { time: 0, autoplay: false }), ...props }, rest)
  const rich = doc(p(t('Under', 'underline'), t(' '), t('Strike', 'strike'), t(' '), t('Code', 'code')), p(t('Link', 'link'), t(' '), t('Mark', 'highlight'), t('next'), t('Bold', 'bold')),
    { type: 'bulletList', content: [item(p(t('disc')))] }, { type: 'orderedList', attrs: { start: 1 }, content: [item(p(t('one'))), item(p(t('two')))] })
  if (name === 'frames') {
    shape('f', 'frame', 200, 160, { w: 220, h: 160, name: 'F' })
    shape('r', 'frame', 620, 200, { w: 220, h: 160, name: 'R' }, { rotation: Math.PI / 6 })
    put('child', 'geo', 180, 60, { w: 160, h: 60, geo: 'rectangle', dash: 'solid', growY: 0, url: '', scale: 1, color: 'red', labelColor: 'black', fill: 'fill', size: 's', font: 'sans', align: 'middle', verticalAlign: 'middle', richText: doc(p()) }, { parentId: 'shape:f' })
  } else if (name === 'text') {
    // A bar stands for a letter whose sides are straight: its outline can be counted.
    shape('geo', 'geo', 100, 100, { w: 300, h: 160, fill: 'solid', color: 'blue', labelColor: 'black', dash: 'solid', font: 'sans', size: 'xl', richText: doc(p(t('l'))) })
    shape('text', 'text', 460, 100, { font: 'sans', size: 'xl', richText: doc(p(t('l'))) })
    shape('scaled', 'text', 560, 100, { font: 'sans', size: 'm', scale: 2, richText: doc(p(t('l'))) })
    shape('arrow', 'arrow', 100, 330, { start: { x: 0, y: 0 }, end: { x: 300, y: 0 }, dash: 'solid', font: 'sans', labelColor: 'black', fill: 'none', richText: doc(p(t('l'))) })
    shape('marked', 'arrow', 100, 710, { start: { x: 0, y: 0 }, end: { x: 900, y: 0 }, dash: 'solid', font: 'sans', size: 'l', color: 'grey', labelColor: 'black', fill: 'none', richText: doc(p(t('AVA', 'underline'), t('T', 'highlight'), t('To '), t('strike', 'strike'), t(' '), t('Link', 'link'), t('Bold', 'bold'))) })
    shape('note', 'note', 460, 220, { font: 'sans', color: 'yellow', labelColor: 'black', richText: doc(p(t('l'))) })
    shape('marks', 'geo', 720, 60, { w: 360, h: 320, fill: 'solid', color: 'green', labelColor: 'black', dash: 'solid', font: 'sans', size: 'l', richText: rich })
    shape('rtl', 'geo', 720, 420, { w: 360, h: 200, fill: 'solid', color: 'orange', labelColor: 'black', dash: 'solid', font: 'sans', size: 'l', richText: doc(p(t('שלום', 'underline'), t(' abc '), t('עולם', 'highlight'))) })
    shape('hand', 'geo', 100, 420, { w: 300, h: 200, fill: 'solid', color: 'violet', labelColor: 'black', dash: 'solid', font: 'draw', size: 'l', richText: doc(p(t('画板 Board')), p(t('mono', 'code'), t(' italic', 'italic'))) })
  } else if (name === 'cards') {
    asset('full', { title: 'A title of the page', description: long, image, favicon }); asset('noimage', { title: 'A title of the page', description: 'A description.', favicon }); asset('bare', {}); asset('only', { image })
    asset('mixed', { title: '书签标题 Mixed 題名 שלום 🙂', description: '一段说明文字，“引号”（括号）挤在一起。שלום עולם 12 and English words, 再来一些中文把三行都占满，看省略号。', favicon, image })
    card('full', 60, 60, 320, 'full'); card('noimage', 400, 60, 101, 'noimage'); card('none', 740, 60, 320, null); card('bare', 400, 220, 46, 'bare'); card('only', 60, 430, 320, 'only'); card('mixed', 400, 430, 320, 'mixed'); card('plain', 740, 430, 46, 'noimage'); card('narrow', 740, 520, 200, 'full', { w: 120 }); card('low', 900, 520, 73, 'noimage', { w: 120 })
    card('quarter', 1250, 430, 160, null, { w: 160, rotation: Math.PI / 2 })
  } else if (name === 'media') {
    media('image', 'image', 60, 60, 220, 160); media('tiny', 'image', 320, 60, 10, 10); media('small', 'image', 360, 60, 24, 18); media('turned', 'image', 520, 60, 160, 120, {}, { rotation: Math.PI / 6 })
    media('circle', 'image', 60, 260, 160, 120, { crop: { topLeft: { x: .2, y: .2 }, bottomRight: { x: .8, y: .8 }, isCircle: true } }); media('flip', 'image', 720, 260, 160, 120, { flipX: true })
    media('video', 'video', 260, 260, 160, 120); media('tinyvideo', 'video', 460, 260, 10, 10)
    put('unknown', 'embed', 60, 440, { w: 120, h: 80, url: 'https://unknown.example.invalid/' })
    const plain = 'data:text/html;charset=utf-8,' + encodeURIComponent(`<!doctype html><body style="margin:0;background:${detailsPicture}"></body>`)
    put('draft', 'embed', 260, 440, { w: 160, h: 100, url: plain }, { meta: { cowartHtmlDraft: true } })
    // A film casts its own shadow; a page of the board's own (above) none (#512).
    put('film', 'embed', 560, 440, { w: 200, h: 140, url: plain }, { meta: { cowartHtmlDraft: true, cowartFilm: true } })
  } else if (name === 'titles') {
    // Frame names as the page shows them: cut with an ellipsis, spaces kept, a line each (#274).
    for (const [id, x, y, w, title] of [['long', 60, 100, 80, 'A very long frame name here'], ['spaces', 260, 100, 220, 'two  spaces   three'],
      ['lines', 560, 100, 220, 'line one\nline two'], ['rtl', 860, 100, 120, 'مرحبا بالعالم هذا اسم طويل'], ['mixed', 60, 300, 70, 'abc שלום def'],
      ['narrow', 260, 300, 30, 'Wide name'], ['empty', 560, 300, 160, '']]) shape(id, 'frame', x, y, { w, h: 80, name: title })
  } else if (name === 'notes') {
    // The paper's shadow, plain, turned and grown (#274).
    shape('plain', 'note', 60, 60, { color: 'yellow', richText: doc(p(t('Hello'))) })
    shape('turned', 'note', 400, 60, { color: 'blue', richText: doc(p()) }, { rotation: Math.PI / 9 })
    shape('grown', 'note', 760, 40, { color: 'green', scale: 1.5, richText: doc(p()) })
  } else if (name === 'many') {
    asset('full', { title: 'A title of the page', description: long, image, favicon })
    for (let i = 0; i < 40; i++) card(`card-${i}`, 20 + i % 8 * 155, 20 + Math.floor(i / 8) * 150, 140, 'full', { w: 140 })
  } else throw new Error('未知的画面细节夹具。')
  const snapshot = executeCanvasCommands(createCanvasSnapshot(), commands).snapshot, records = Object.values(snapshot.store)
  return { snapshot, textEditingFixture: true, exportFixture: true, count: records.filter(record => record.typeName === 'shape').length, counts: {}, assetCount: 0, viewState: { currentPageId: 'page:page', camera: { x: 0, y: 0, z: 1 } } }
}

// Read from the running legacy board on 2026-11-30, both themes, at 4 pixels per
// unit: what lies flat inside a card, and how its shadow fades, half a unit apart.
// A film's own shadow (#512) read from it on 2026-12-05 at 2 pixels per unit, beside
// it and above it, a unit apart from two units out: the half unit from there outwards.
// (The old film lay a tenth of a pixel off, so a unit out its frame's white edge shows.)
export const detailsReadings = {
  light: {
    card: { border: '#ffffff', copy: '#f7f7f7', line: '#dedede', blank: '#f1f1f1', divider: '#dedede', blankDivider: '#d4d4d4' },
    shadow: { below: 'c4c5c6 c9cacb cecfd0 d2d3d4 d9dadb dedfe0 e2e3e4 e7e8e9 ecedee eeeff0 f1f2f3 f3f4f5 f5f6f7 f6f7f8 f7f8f9 f8f9fa', above: 'f1f2f3 f3f4f5 f5f6f7 f6f7f8 f7f8f9 f8f9fa', left: 'dadbdc e0e0e1 e5e6e7 e9eaeb eff0f1 f1f2f2 f3f4f5 f5f6f7 f6f7f8 f7f8f9' },
    placeholder: { surface: '#edf0f2', border: '#e7ebee', ink: '#6e7477' },
    film: {
      left: ['eaecee ebedef eceef0 edeef0 eeeff1 eff0f2 eff1f2 f0f1f3 f1f2f4 f1f3f4 f2f3f5 f3f4f5 f3f4f6 f4f5f6',
        'f4f5f7 f5f6f7 f5f6f8 f6f7f8 f6f7f8 f6f7f9 f7f8f9 f7f8f9 f7f8f9 f7f8fa f8f9fa f8f9fa f8f9fa f8f9fa f8f9fa'].join(' '),
      above: 'f2f3f5 f3f4f5 f3f4f6 f4f5f6 f4f5f7 f5f6f7 f5f6f8 f6f7f8 f6f7f8 f6f7f9 f7f8f9 f7f8f9 f7f8f9 f7f8fa f8f9fa',
    },
  },
  dark: {
    card: { border: '#353442', copy: '#242429', line: '#33333d', blank: '#2b2b30', divider: '#3d3d47', blankDivider: '#474750' },
    shadow: { below: '0c0c0d 0d0d0d 0e0e0e 0e0e0f 0e0e0f 0e0e0f 0e0e0f 0f0f10 0f0f10 101010 101011 101011', above: '101011 101011 101011 101011', left: '0e0e0f 0e0e0f 0e0e0f 0f0f10 101011 101011' },
    placeholder: { surface: '#1a1a1c', border: '#171a1c', ink: '#bdc0c2' },
    film: {
      left: ['101013 101012 101012 101012 101012 101012 101012 101012 101012 101012 101012 101012 101012 101012',
        '101011 101011 101011 101011 101011 101011 101011 101011 101011 101011 101011 101011 101011 101011 101011'].join(' '),
      above: '101012 101012 101012 101012 101011 101011 101011 101011 101011 101011 101011 101011 101011 101011 101011',
    },
  },
}
