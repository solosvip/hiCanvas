import { getIndicesBetween } from '@tldraw/utils'
import { getShapeAncestors } from '../shape-coordinates.js'
import { getSlidesPages, getSlidesSpacing, isSlidesContainer, isSlidesPage } from '../slides-layout.js'
import { assignIndices, inLayerOrder } from '../sibling-order.js'
import { reparentPose } from '../container-geometry.js'
import { getTargetShapes } from '../shape-targets.js'
import { editError } from '../words.js'

const byIndex = (a, b) => a.index < b.index ? -1 : a.index > b.index ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0
const sizeOf = shape => Math.max(1, Number(shape.props?.w) || 1)
const isContainer = record => record?.typeName === 'page'
  || record?.typeName === 'shape' && ['frame', 'group'].includes(record.type)

// The ancestry of each shape looked at, enough for noParent/loop checks and reparentPose.
function capture(store, ids) {
  const records = Object.create(null)
  for (const id of ids) {
    const seen = new Set()
    for (let record = store.get(id); record; record = record.typeName === 'shape' ? store.get(record.parentId) : null) {
      if (seen.has(record.id)) throw editError('shape.loop')
      seen.add(record.id)
      records[record.id] = record
    }
  }
  return records
}

// Slide pages are ordered by where they lie across the set, so moving one changes the left-to-right
// positions of the whole set; the transaction's slides reconcile settles the final layout.
function placeInSlides(store, records, container, roots, target, where) {
  const ids = new Set(roots.map(shape => shape.id))
  const children = store.query.records('shape', () => ({ parentId: { eq: container.id } })).get()
  const pages = getSlidesPages(container, children)
  const inside = pages.filter(page => ids.has(page.id))
  const insideIds = new Set(inside.map(page => page.id))
  const moving = [...inside, ...inLayerOrder(records, roots.filter(shape => !insideIds.has(shape.id)))]
  const remaining = pages.filter(page => !ids.has(page.id))
  let order
  if (where === 'into') order = [...remaining, ...moving]
  else {
    const at = remaining.findIndex(page => page.id === target.id)
    const insert = where === 'above' ? at : at + 1
    order = [...remaining.slice(0, insert), ...moving, ...remaining.slice(insert)]
  }
  const same = order.length === pages.length && order.every((page, i) => page.id === pages[i].id)
    && moving.every(shape => shape.parentId === container.id)
  if (same) return { shapeIds: [] }
  const { padding, gap } = getSlidesSpacing(container, order)
  let cursor = padding
  const moved = new Set(roots.map(shape => shape.id)), changed = []
  for (const page of order) {
    const next = { parentId: container.id, x: cursor, y: padding, rotation: 0 }
    cursor += sizeOf(page) + gap
    if (page.parentId === next.parentId && page.x === next.x && page.y === next.y && page.rotation === 0) continue
    if (page.isLocked) throw editError('slides.locked', [], { code: 'slides-layout-locked' })
    store.put([{ ...page, ...next }])
    if (moved.has(page.id)) changed.push(page.id)
  }
  return { shapeIds: changed }
}

// Moving rows in the layer list (#979): above or below a sibling or into a frame or group, keeping
// where it lies on the board; slide pages change their left-to-right order instead. Locked shapes,
// locked containers and loops are refused as by reparent_shapes.
export function placeShapes(store, { ids, targetId, where }) {
  if (!['above', 'below', 'into'].includes(where)) throw editError('layer.where')
  const shapes = getTargetShapes(store, ids)
  const target = typeof targetId === 'string' ? store.get(targetId) : null
  if (target?.typeName !== 'shape') throw editError('shape.notFound', [String(targetId)])
  if (!shapes.length) return { shapeIds: [] }
  const records = capture(store, [targetId, ...shapes.map(shape => shape.id)])
  const parentId = where === 'into' ? targetId : target.parentId
  const parent = records[parentId] ?? store.get(parentId)
  if (!isContainer(parent)) throw editError('shape.badParent')
  const chain = parent.typeName === 'shape' ? [parent, ...getShapeAncestors(records, parent.parentId)] : []
  if (chain.some(record => record.isLocked)) throw editError('shape.lockedFrame')
  const selected = new Set(shapes.map(shape => shape.id))
  const roots = shapes.filter(shape => !getShapeAncestors(records, shape.parentId).some(record => selected.has(record.id)))
  for (const shape of roots) {
    if (shape.id === parentId || chain.some(record => record.id === shape.id)) throw editError('shape.loop')
    if (shape.isLocked || getShapeAncestors(records, shape.parentId).some(record => record.isLocked)) throw editError('shape.lockedShape')
  }
  if (where !== 'into' && roots.some(shape => shape.id === targetId)) return { shapeIds: [] }
  const slides = where === 'into' ? target : parent
  if (isSlidesContainer(slides) && roots.length && roots.every(isSlidesPage) && (where === 'into' || isSlidesPage(target))) {
    return placeInSlides(store, records, slides, roots, target, where)
  }
  const moving = inLayerOrder(records, roots)
  const movingIds = new Set(moving.map(shape => shape.id))
  const siblings = store.query.records('shape', () => ({ parentId: { eq: parentId } })).get()
    .filter(shape => !movingIds.has(shape.id)).sort(byIndex)
  const targetIndex = siblings.findIndex(shape => shape.id === targetId)
  if (where !== 'into' && targetIndex < 0) throw editError('shape.noParent')
  const insert = where === 'into' ? siblings.length : where === 'above' ? targetIndex + 1 : targetIndex
  const desired = [...siblings.slice(0, insert), ...moving, ...siblings.slice(insert)]
  let indices
  if (moving.some(shape => shape.parentId !== parentId)) {
    const below = desired[insert - 1]?.index, above = desired[insert + moving.length]?.index
    const fresh = getIndicesBetween(below, above, moving.length)
    indices = new Map(moving.map((shape, i) => [shape.id, fresh[i]]))
  } else indices = new Map(assignIndices(desired, movingIds).map(record => [record.id, record.index]))
  const changed = []
  for (const shape of moving) {
    const next = { index: indices.get(shape.id) ?? shape.index, ...(shape.parentId !== parentId && reparentPose({ store: records }, shape, parentId)) }
    const moved = shape.parentId !== parentId || next.index !== shape.index || next.x !== shape.x || next.y !== shape.y || next.rotation !== shape.rotation
    if (!moved) continue
    store.put([{ ...shape, parentId, ...next }])
    changed.push(shape.id)
  }
  return { shapeIds: changed }
}
