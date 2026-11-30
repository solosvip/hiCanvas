import { CanvasEditError } from '../errors.js'
import { flattenPlan, validateFlattenImage } from '../flatten-plan.js'
import { isSlidesContainer, planSlidesLayout } from '../slides-layout.js'
import { createShape } from './create-shape.js'
import { deleteRecords } from './delete.js'

const receipt = message => { throw new CanvasEditError(message, 'flatten-invalid-receipt') }
const shapeChildren = (store, parentId) => store.allRecords().filter(record => record.typeName === 'shape' && record.parentId === parentId)

// One command replaces every part in one transaction, so one undo restores all.
// The client sends only images and their bounds per part; which shapes form a
// part, the parents and the layers are recomputed here from the store.
export function flattenShapes(store, { ids, parts }) {
  const plan = flattenPlan(store.getStoreSnapshot('document'), ids)
  if (plan.status !== 'ready') throw new CanvasEditError('请选择需要扁平化的对象。')
  if (!Array.isArray(parts) || parts.length !== plan.parts.length) receipt('扁平化分组与当前画板不一致，请重新操作。')
  const byIds = new Map(parts.map(part => [JSON.stringify(part?.ids), part])), seen = new Set()
  const work = plan.parts.map(source => {
    const part = byIds.get(JSON.stringify(source.ids))
    if (!part) receipt('扁平化分组与当前画板不一致，请重新操作。')
    const { image, bounds, id = `shape:${globalThis.crypto.randomUUID()}`, assetId = `asset:${globalThis.crypto.randomUUID()}` } = part
    validateFlattenImage(image, bounds)
    if (typeof id !== 'string' || !id.startsWith('shape:') || typeof assetId !== 'string' || !assetId.startsWith('asset:') || store.has(id) || store.has(assetId) || seen.has(id) || seen.has(assetId)) throw new CanvasEditError('新图片 ID 无效、重复或已存在。')
    seen.add(id); seen.add(assetId)
    return { ...source, image, bounds, id, assetId }
  })
  for (const part of work) createShape(store, { id: part.id, shapeType: 'image', parentId: part.parentId, x: part.bounds.x, y: part.bounds.y, props: { w: part.bounds.w, h: part.bounds.h, assetId: part.assetId } })
  // Groups are judged by their final children, with every new image in place:
  // a group split into two images keeps both and survives. Only ancestors that
  // finalization will dissolve pass their opacity into the image; surviving
  // parents still apply theirs once.
  const removed = new Set(work.flatMap(part => part.ids)), created = new Set(work.map(part => part.id))
  const replacements = work.map(part => {
    let opacity = 1, current = part.id, ancestor = store.get(part.parentId)
    while (ancestor?.type === 'group') {
      const remaining = shapeChildren(store, ancestor.id).filter(child => !removed.has(child.id))
      if (remaining.length !== 1 || remaining[0].id !== current) break
      opacity *= ancestor.opacity; current = ancestor.id; ancestor = store.get(ancestor.parentId)
    }
    return { ...store.get(part.id), index: part.index, opacity }
  })
  const flattened = new Set(work.flatMap(part => part.allIds))
  for (const parentId of new Set(work.map(part => part.parentId))) {
    const parent = store.get(parentId)
    if (!isSlidesContainer(parent)) continue
    const children = shapeChildren(store, parentId).filter(child => !flattened.has(child.id) && !created.has(child.id)).concat(replacements.filter(shape => shape.parentId === parentId))
    // A multi-page merge must not silently resize the deck or move its other
    // pages during shared finalization. Flatten the whole deck instead.
    if (planSlidesLayout(parent, children).length) throw new CanvasEditError('合成图片会改变幻灯片排版，请选择整个幻灯片框扁平化。')
  }
  store.put([...work.map(part => ({ id: part.assetId, typeName: 'asset', type: 'image', props: { name: 'Flattened selection', src: part.image.src, w: part.image.w, h: part.image.h, mimeType: part.image.mimeType, isAnimated: false }, meta: {} })), ...replacements])
  // Shared deletion pins surviving external arrow terminals and removes only
  // bindings into deleted targets. Its opposite terminal remains bound.
  deleteRecords(store, { ids: [...removed] })
  return { shapeIds: work.map(part => part.id), assetIds: work.map(part => part.assetId), parentIds: work.map(part => part.parentId) }
}
