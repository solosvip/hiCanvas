// Boards for the tests of which layer a shape is in and where in it (#295, #308, #309):
// commands that make them, and the layers read as "parent: children from the bottom".
import { executeCanvasCommands } from '../engine/index.js'

export const geo = (id, x, y, extra = {}) => ({ type: 'create_shape', id: `shape:${id}`, shapeType: 'geo', x, y, props: { w: 100, h: 100, fill: 'solid' }, ...extra })
export const frame = (id, x, y, extra = {}) => ({ type: 'create_shape', id: `shape:${id}`, shapeType: 'frame', x, y, props: { w: 600, h: 560 }, ...extra })
export const arrow = (id, x = 200, y = 350, extra = {}) => ({ type: 'create_shape', id: `shape:${id}`, shapeType: 'arrow', x, y, props: { start: { x: 0, y: 0 }, end: { x: 200, y: 0 } }, ...extra })
export const bind = (from, terminal, to, id = `${from}-${terminal}`) => ({ type: 'put', record: { id: `binding:${id}`, typeName: 'binding', type: 'arrow', fromId: `shape:${from}`, toId: `shape:${to}`, meta: {}, props: { terminal, normalizedAnchor: { x: .5, y: .5 }, isExact: false, isPrecise: false, snap: 'none' } } })
export const both = (from, start, end) => [bind(from, 'start', start), bind(from, 'end', end)]
export const reparent = (ids, parent) => ({ type: 'reparent_shapes', ids: ids.map(id => `shape:${id}`), parentId: parent === 'page' ? 'page:page' : `shape:${parent}` })
export const reorder = (ids, operation) => ({ type: 'reorder_shapes', ids: ids.map(id => `shape:${id}`), operation })
export const run = (snapshot, ...commands) => executeCanvasCommands(snapshot, commands.flat()).snapshot

const short = id => id.replace('shape:', '').replace(/^page:.*/, 'page')
// Shapes without a name of their own (copies) are read by the names given.
export function layers(snapshot, names = new Map()) {
  const shapes = Object.values(snapshot.store).filter(r => r.typeName === 'shape'), rows = [], name = id => names.get(id) ?? short(id)
  const walk = parent => { const kids = shapes.filter(r => r.parentId === parent).sort((a, b) => a.index < b.index ? -1 : 1); if (kids.length) rows.push(`${name(parent)}: ${kids.map(r => name(r.id)).join(' ')}`); kids.forEach(r => walk(r.id)) }
  walk(Object.values(snapshot.store).find(r => r.typeName === 'page').id)
  return rows.join(' | ')
}
