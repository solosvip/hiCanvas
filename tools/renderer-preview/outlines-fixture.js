import { createCanvasSnapshot } from '../../model/index.js'
import { executeCanvasCommands } from '../../engine/index.js'

const picture = `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="120"><rect width="100%" height="100%" fill="#cc8800"/></svg>')}`
const word = text => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })

// The board the legacy readings of 2026-11-30 were taken on, with one of every
// kind. Places are whole pixels at 100%, so a line is read without its blur.
export function createOutlinesFixture(name = 'board') {
  const commands = [], shape = (id, shapeType, x, y, props, rest) => commands.push({ type: 'create_shape', id: `shape:${id}`, shapeType, x, y, props, ...rest })
  const solid = (id, x, y, props, rest) => shape(id, 'geo', x, y, { w: 160, h: 100, dash: 'solid', fill: 'solid', ...props }, rest)
  if (name === 'board') {
    solid('rect', 120, 120); solid('ell', 340, 120, { geo: 'ellipse' }); solid('star', 560, 120, { geo: 'star' })
    shape('arrow', 'arrow', 120, 280, { start: { x: 0, y: 0 }, end: { x: 160, y: 60 }, bend: 30, dash: 'solid', richText: word('Lab') })
    shape('frame', 'frame', 340, 300, { w: 220, h: 160, name: 'F' })
    solid('kid', 20, 30, { w: 60, h: 50 }, { parentId: 'shape:frame' })
    commands.push({ type: 'put', record: { id: 'asset:picture', typeName: 'asset', type: 'image', meta: {}, props: { name: 'p', src: picture, w: 160, h: 120, mimeType: 'image/svg+xml', isAnimated: false } } })
    commands.push({ type: 'put', record: { id: 'shape:img', typeName: 'shape', type: 'image', parentId: 'page:page', index: 'a8', x: 620, y: 300, rotation: 0, isLocked: false, opacity: 1, meta: {}, props: { w: 160, h: 120, assetId: 'asset:picture', playing: false, url: '', crop: null, flipX: false, flipY: false, altText: '' } } })
    shape('text', 'text', 620, 480, { size: 'xl', font: 'sans', richText: word('Text') })
    solid('tilt', 900, 140, {}, { rotation: Math.PI / 6 }); solid('locked', 120, 520)
    shape('line', 'line', 340, 520, { dash: 'solid', points: { a1: { id: 'a1', index: 'a1', x: 0, y: 0 }, a2: { id: 'a2', index: 'a2', x: 160, y: 60 } } })
    shape('note', 'note', 900, 360, {})
    commands.push({ type: 'toggle_lock', ids: ['shape:locked'] })
  } else if (name === 'edges') {
    solid('a', 100, 100); solid('b', 260, 100); solid('c', 100, 300)
  } else if (name === 'groups') {
    solid('a', 100, 100); solid('b', 320, 100, { geo: 'ellipse' }); solid('c', 100, 400)
    commands.push({ type: 'group_shapes', ids: ['shape:a', 'shape:b'], groupId: 'shape:g' })
  } else if (name === 'bound') {
    solid('from', 100, 100); solid('to', 500, 260)
    shape('link', 'arrow', 0, 0, { start: { x: 180, y: 150 }, end: { x: 580, y: 310 }, dash: 'solid' })
    for (const [terminal, target] of [['start', 'from'], ['end', 'to']]) commands.push({ type: 'put', record: { id: `binding:${terminal}`, typeName: 'binding', type: 'arrow', fromId: 'shape:link', toId: `shape:${target}`, meta: {}, props: { terminal, normalizedAnchor: { x: .5, y: .5 }, isExact: false, isPrecise: false, snap: 'none' } } })
  } else throw new Error('未知描边夹具。')
  const snapshot = executeCanvasCommands(createCanvasSnapshot(), commands).snapshot, records = Object.values(snapshot.store).filter(record => record.typeName === 'shape')
  return { snapshot, count: records.length, counts: Object.fromEntries([...new Set(records.map(record => record.type))].map(type => [type, records.filter(record => record.type === type).length])), viewState: { currentPageId: 'page:page', camera: { x: 0, y: 0, z: 1 } }, outlinesFixture: true }
}
