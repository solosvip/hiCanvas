import { createCanvasSnapshot } from '../../model/index.js'
import { executeCanvasCommands } from '../../engine/index.js'

const word = text => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })
// One of every kind that is pointed at in its own way, far enough apart at 50%.
// Whole pixels, and distances of 8 from an edge are whole pixels as well.
export function createPickFixture() {
  const shape = (id, shapeType, x, y, props, rest) => ({ type: 'create_shape', id: `shape:${id}`, shapeType, x, y, props, ...rest })
  const solid = (id, x, y, rest) => shape(id, 'geo', x, y, { w: 160, h: 100, dash: 'solid', fill: 'solid' }, rest)
  const hollow = (id, x, y, props) => shape(id, 'geo', x, y, { w: 240, h: 200, dash: 'solid', fill: 'none', ...props })
  const snapshot = executeCanvasCommands(createCanvasSnapshot(), [
    solid('solid', 100, 100), hollow('hollow', 340, 100), hollow('label', 660, 100, { richText: word('Lab') }),
    shape('frame', 'frame', 100, 400, { w: 300, h: 240, name: 'Frame' }), solid('kid', 60, 80, { parentId: 'shape:frame' }),
    shape('line', 'line', 480, 400, { dash: 'solid', points: { a1: { id: 'a1', index: 'a1', x: 0, y: 0 }, a2: { id: 'a2', index: 'a2', x: 160, y: 0 } } }),
    solid('a', 480, 480), solid('b', 860, 480), solid('c', 670, 500),
    solid('m', 1000, 100), hollow('n', 1000, 240, { w: 200, h: 120 }), { type: 'group_shapes', ids: ['shape:m', 'shape:n'], groupId: 'shape:group' },
  ]).snapshot
  const records = Object.values(snapshot.store).filter(record => record.typeName === 'shape')
  return { snapshot, count: records.length, counts: Object.fromEntries([...new Set(records.map(record => record.type))].map(type => [type, records.filter(record => record.type === type).length])), viewState: { currentPageId: 'page:page', camera: { x: 0, y: 0, z: 1 } }, textEditingFixture: true, pickFixture: true }
}
