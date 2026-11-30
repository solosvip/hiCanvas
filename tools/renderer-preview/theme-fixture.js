import { DefaultColorStyle } from '@tldraw/tlschema'
import { createCanvasSnapshot } from '../../model/index.js'
import { executeCanvasCommands } from '../../engine/index.js'
import { strokeProps, strokeSegment } from './stroke-fixtures.js'

const fills = ['none', 'solid', 'semi', 'fill', 'lined-fill', 'pattern']
const doc = (...content) => ({ type: 'doc', content }), p = (...content) => ({ type: 'paragraph', content })
const t = (text, ...marks) => ({ type: 'text', text, marks: marks.map(type => ({ type, ...(type === 'link' && { attrs: { href: 'https://example.invalid/' } }) })) })

// One row per colour, and the theme's own objects beside them. `cells` says where
// a colour lies flat on the page, for checks that read pixels.
export function createThemeFixture() {
  const initial = createCanvasSnapshot(), pageId = Object.values(initial.store).find(record => record.typeName === 'page').id
  const commands = [], cells = []
  const shape = (id, shapeType, x, y, props, rest) => commands.push({ type: 'create_shape', id: `shape:${id}`, shapeType, x, y, props, ...rest })
  const put = (id, type, x, y, props) => commands.push({ type: 'put', record: { id: `shape:${id}`, typeName: 'shape', type, parentId: pageId, index: 'a1', x, y, rotation: 0, isLocked: false, opacity: 1, meta: {}, props } })
  DefaultColorStyle.values.forEach((color, row) => {
    const y = 16 + row * 54
    fills.forEach((fill, i) => {
      shape(`${color}-${fill}`, 'geo', 20 + i * 64, y, { w: 52, h: 40, color, labelColor: color, fill, dash: 'solid', size: 'm' })
      cells.push({ color, fill, x: 46 + i * 64, y: y + 20, edge: { x: 20 + i * 64, y: y + 20 } })
    })
    shape(`${color}-note`, 'note', 408, y, { color, labelColor: 'black', scale: .2, richText: doc(p()) })
    cells.push({ color, note: true, x: 428, y: y + 20 })
    shape(`${color}-text`, 'text', 470, y + 4, { color, size: 's', font: 'sans', richText: doc(p(t('Aa'))) })
    put(`${color}-highlight`, 'highlight', 520, y + 20, strokeProps('highlight', { color, size: 's', segments: [strokeSegment([{ x: 0, y: 0, z: .5 }, { x: 60, y: 0, z: .5 }], 'straight')] }))
    cells.push({ color, highlight: true, x: 550, y: y + 20 })
    put(`${color}-draw`, 'draw', 610, y + 6, strokeProps('draw', { color, size: 's', segments: [strokeSegment(Array.from({ length: 25 }, (_, i) => ({ x: i * 2.5, y: 14 + Math.sin(i / 24 * Math.PI * 2) * 12, z: .5 })))] }))
    shape(`${color}-arrow`, 'arrow', 690, y + 20, { color, labelColor: color, size: 's', font: 'sans', fill: 'none', end: { x: 150, y: 0 }, richText: doc(p(t('Aa'))) })
  })
  shape('frame-black', 'frame', 880, 40, { w: 170, h: 110, name: '黑色画框', color: 'black' })
  shape('frame-red', 'frame', 1080, 40, { w: 170, h: 110, name: '红色画框', color: 'red' })
  shape('in-frame', 'geo', 900, 70, { w: 60, h: 40, color: 'blue', fill: 'solid', dash: 'draw' })
  shape('note', 'note', 880, 180, { color: 'blue', labelColor: 'black', font: 'sans', size: 's', richText: doc(p(t('便签')), p(t('高亮', 'highlight'), t(' '), t('链接', 'link'))) })
  shape('text', 'text', 1100, 190, { color: 'black', font: 'sans', size: 's', richText: doc(p(t('正文 ')), p(t('高亮', 'highlight'), t(' '), t('链接', 'link')), p(t('代码 code', 'code'), t(' '), t('删除', 'strike'))) })
  shape('geo', 'geo', 1100, 290, { url: 'https://example.invalid/', w: 150, h: 90, color: 'green', labelColor: 'red', fill: 'semi', font: 'sans', size: 's', richText: doc(p(t('标签'))) })
  commands.push({ type: 'put', record: { id: 'asset:card', typeName: 'asset', type: 'bookmark', meta: {}, props: { src: 'https://synthetic.invalid', title: '合成书签', description: '一段合成说明', image: '', favicon: '' } } })
  put('card', 'bookmark', 880, 420, { w: 170, h: 180, url: 'https://synthetic.invalid', assetId: 'asset:card' })
  shape('missing-video', 'video', 1080, 420, { w: 170, h: 80, assetId: null })
  shape('task', 'frame', 880, 640, { w: 170, h: 90, name: '任务', color: 'black' }, { meta: { hicanvasGeneration: { status: 'failed', error: '合成错误' } } })
  shape('embed', 'embed', 1080, 520, { w: 170, h: 80, url: 'https://unknown.example.invalid/' })
  const snapshot = executeCanvasCommands(initial, commands).snapshot, { store } = snapshot
  store['shape:in-frame'] = { ...store['shape:in-frame'], parentId: 'shape:frame-black', x: 20, y: 30 }
  store['user:author'] = { id: 'user:author', typeName: 'user', name: 'Synthetic', color: '#FF802B', imageUrl: '', meta: {} }
  store['shape:note'].props.textFirstEditedBy = 'author'
  const shapes = Object.values(store).filter(record => record.typeName === 'shape')
  return { snapshot, themeFixture: true, cells, textEditingFixture: true, exportFixture: true, count: shapes.length, counts: {}, assetCount: 1, viewState: { currentPageId: pageId, camera: { x: 0, y: 0, z: 1 } } }
}
