import { createConnectionContext, orderedChildren, shapeToPagePoint, pageToShapePoint, getShapePageBounds } from '../renderer/geometry.js'
import { editError } from './words.js'

const invalid = (key, values = []) => { throw editError(key, values, { code: 'flatten-unavailable' }) }
function lineage(records, id) {
  const result = [], seen = new Set()
  for (let record = records[id]; record?.typeName === 'shape'; record = records[record.parentId]) {
    if (seen.has(record.id)) invalid('flatten.parentLoop')
    seen.add(record.id); result.push(record)
  }
  return result
}

// Both the interaction's last pre-submit check and the authoritative command
// validate the same bounded asset intent. Board ownership stays in the host.
export function validateFlattenImage(image, bounds) {
  const scale = image?.mimeType === 'image/svg+xml' ? 1 : image?.mimeType === 'image/png' ? 2 : 0, extension = scale === 1 ? 'svg' : 'png'
  if (!scale || !bounds || !['x', 'y', 'w', 'h'].every(key => Number.isSafeInteger(bounds[key])) || bounds.w <= 0 || bounds.h <= 0
    || ![image.w, image.h].every(n => Number.isSafeInteger(n) && n > 0 && n <= 8192) || image.w * image.h > 16_000_000 || image.w !== bounds.w * scale
    || image.h !== bounds.h * scale || image.isAnimated !== false || typeof image.src !== 'string'
    || !new RegExp(`^/c/[0-9a-f-]{36}/assets/[a-zA-Z0-9_-]+-media-import-[a-zA-Z0-9_-]+\\.${extension}$`).test(image.src)) {
    throw editError('flatten.badReceipt', [], { code: 'flatten-invalid-receipt' })
  }
}

// #236 legacy observation, 2026-11-29: offscreen native Shift+F on synthetic
// boards, zoom 1 and DPR 1, outbound network blocked (runs multi-1796016337501
// and multi-1796016547312 in the lead's .scratch/flatten-observation/).
// - Two same-parent 160×100 rectangles: horizontal edge gap 128 gives one image,
//   128.99 and 129 give two; vertical 129 and diagonal 129/129 give two, while
//   diagonal 100/100 (corners 141 apart) still gives one. So the rule compares
//   page-space bounding boxes on each axis separately, not straight distance.
// - The gap stays 128 for 80×50 and 320×200 shapes and at zoom 0.5/2 and DPR 2;
//   rotation uses the rotated page bounding box (gap 129 merged at 0.35 rad).
// - A–B–C chains merge transitively; an unselected bridge does not link A and C.
// Approved differences (see the feature list): parts never cross a parent, a part
// holding an unselected sibling is refused, each part keeps its lowest source
// index, and a lone existing image is left untouched. Layers of different parts
// may interleave as in the legacy editor: parts are more than 128 apart on some
// axis, so they never cover each other and their relative layer cannot show.
export const FLATTEN_MERGE_GAP = 128
export const MAX_FLATTEN_PARTS = 100
const near = (a, b) => Math.max(a.x - (b.x + b.w), b.x - (a.x + a.w)) <= FLATTEN_MERGE_GAP && Math.max(a.y - (b.y + b.h), b.y - (a.y + a.h)) <= FLATTEN_MERGE_GAP
const byIndex = (a, b) => a.index < b.index ? -1 : a.index > b.index ? 1 : a.id.localeCompare(b.id)

// Connected components of "near" as lists of positions. Boxes are sorted by left
// edge and visited ones are skipped, so dense and spread selections both stay
// near-linear: toolbars query availability while thousands of shapes are selected.
function components(boxes) {
  const order = boxes.map((_, i) => i).filter(i => boxes[i]).sort((a, b) => boxes[a].x - boxes[b].x), count = order.length
  const skip = Array.from({ length: count + 1 }, (_, n) => n), result = []
  const open = n => { while (skip[n] !== n) { skip[n] = skip[skip[n]]; n = skip[n] } return n }
  const widest = order.reduce((max, i) => Math.max(max, boxes[i].w), 0)
  for (let start = open(0); start < count; start = open(start)) {
    const part = [order[start]]; skip[start] = start + 1
    for (const i of part) {
      const box = boxes[i], from = box.x - FLATTEN_MERGE_GAP - widest, to = box.x + box.w + FLATTEN_MERGE_GAP
      let low = 0, high = count
      while (low < high) { const middle = low + high >> 1; if (boxes[order[middle]].x < from) low = middle + 1; else high = middle }
      for (let n = open(low); n < count && boxes[order[n]].x <= to; n = open(n + 1)) if (near(box, boxes[order[n]])) { part.push(order[n]); skip[n] = n + 1 }
    }
    result.push(part)
  }
  // A shape without visible bounds stays alone; the renderer reports it as empty.
  boxes.forEach((box, i) => { if (!box) result.push([i]) })
  return result
}

// Only same-parent roots can share an image. A group's box is the same union of
// its non-group descendants as getShapePageBounds, reusing one child index and
// one connection context instead of rebuilding both per selected shape.
function partition(snapshot, roots, children) {
  const groups = new Map(), context = createConnectionContext(Object.values(snapshot.store))
  function pageBox(id) {
    if (snapshot.store[id].type !== 'group') return getShapePageBounds(snapshot, id, context)
    const pending = [id], seen = new Set(pending)
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity
    for (const parentId of pending) for (const child of children.get(parentId) || []) {
      if (seen.has(child.id)) invalid('flatten.childLoop')
      seen.add(child.id); pending.push(child.id)
      const box = child.type === 'group' ? null : getShapePageBounds(snapshot, child.id, context)
      if (box) { left = Math.min(left, box.x); top = Math.min(top, box.y); right = Math.max(right, box.x + box.w); bottom = Math.max(bottom, box.y + box.h) }
    }
    return left === Infinity ? null : { x: left, y: top, w: right - left, h: bottom - top }
  }
  for (const shape of roots) { if (!groups.has(shape.parentId)) groups.set(shape.parentId, []); groups.get(shape.parentId).push(shape) }
  const parts = [...groups.values()].flatMap(members => components(members.map(shape => pageBox(shape.id))).map(part => part.map(i => members[i])))
  return parts.map(part => part.sort(byIndex)).sort((a, b) => a[0].parentId === b[0].parentId ? byIndex(a[0], b[0]) : a[0].parentId < b[0].parentId ? -1 : 1)
}

export function flattenPlan(snapshot, ids) {
  const records = snapshot?.store
  if (!records || !Array.isArray(ids) || ids.some(id => typeof id !== 'string' || records[id]?.typeName !== 'shape')) invalid('flatten.needTargets')
  const selected = new Set(ids)
  if (!selected.size) return { status: 'unavailable', reason: 'empty-selection' }
  const roots = [...selected].map(id => records[id]).filter(shape => !lineage(records, shape.parentId).some(parent => selected.has(parent.id))).sort(byIndex)
  const children = orderedChildren(Object.values(records)), parts = [], kept = [], chosen = new Set(roots.map(shape => shape.id)), layers = new Map()
  // Per parent: each child's position and how many unselected siblings precede it.
  const layer = parentId => {
    if (!layers.has(parentId)) {
      let unselected = 0
      layers.set(parentId, new Map((children.get(parentId) || []).map(shape => [shape.id, chosen.has(shape.id) ? unselected : ++unselected])))
    }
    return layers.get(parentId)
  }
  for (const sources of partition(snapshot, roots, children)) {
    const parentId = sources[0].parentId, ancestors = lineage(records, parentId), pageId = ancestors.length ? ancestors.at(-1).parentId : parentId
    if (records[pageId]?.typeName !== 'page') invalid('flatten.noPage')
    const included = new Set(sources.map(shape => shape.id)), pending = [...included]
    for (const id of pending) for (const child of children.get(id) || []) {
      if (included.has(child.id)) invalid('flatten.childLoop')
      included.add(child.id); pending.push(child.id)
    }
    // F11/F12/F18: lock changes never cause a partial replacement. Include locked
    // descendants of a selected container, as well as every effective ancestor.
    if ([...included].some(id => records[id].isLocked) || ancestors.some(shape => shape.isLocked)) invalid('flatten.locked')
    // A lone existing image needs no re-encoding (#213); it stays as it is.
    if (sources.length === 1 && sources[0].type === 'image') { kept.push(sources[0].id); continue }
    // One bitmap cannot keep an unselected sibling's place between its sources.
    const positions = layer(parentId)
    if (positions.get(sources[0].id) !== positions.get(sources.at(-1).id)) invalid('flatten.gap')
    parts.push({ ids: sources.map(shape => shape.id), allIds: [...included], parentId, pageId, index: sources[0].index })
  }
  if (!parts.length) return { status: 'unavailable', reason: 'already-image' }
  if (parts.length > MAX_FLATTEN_PARTS) invalid('flatten.tooManyParts', [MAX_FLATTEN_PARTS])
  return { status: 'ready', ids: roots.map(shape => shape.id), parts, kept }
}

// Built per part and only while rendering it, so N parts never hold N board copies.
export function flattenRenderSnapshot(snapshot, { ids, allIds, parentId, pageId }) {
  const records = snapshot.store, ancestors = lineage(records, parentId), children = orderedChildren(Object.values(records))
  const roots = ids.map(id => records[id]), included = new Set(allIds)
  const renderSnapshot = structuredClone(snapshot), bindings = Object.values(records).filter(record => record.typeName === 'binding')
  // Render in the parent's LOCAL coordinates. The replacement inherits its
  // original parent transform/opacity/clip once, rather than baking them twice.
  // Keep bound routes, including arc curvature/elbow exit normals, unchanged.
  // External targets get read-only geometry copies in the same local space;
  // they are NOT selected/rendered and never enter the committed document.
  for (const shape of roots) renderSnapshot.store[shape.id].parentId = pageId
  const targets = new Map(), parentRotation = ancestors.reduce((sum, shape) => sum + shape.rotation, 0)
  function copyTarget(id) {
    if (targets.has(id)) return targets.get(id)
    const source = records[id]
    if (source?.typeName !== 'shape') invalid('flatten.bindingGone')
    const copied = new Map(), visit = original => {
      let copyId
      do { copyId = `shape:flatten-context-${globalThis.crypto.randomUUID()}` } while (renderSnapshot.store[copyId])
      copied.set(original.id, copyId)
      const copy = structuredClone(original); copy.id = copyId
      renderSnapshot.store[copyId] = copy
      for (const child of children.get(original.id) || []) visit(child)
    }
    visit(source)
    for (const [originalId, copyId] of copied) {
      const copy = renderSnapshot.store[copyId]
      copy.parentId = copied.get(records[originalId].parentId) || pageId
    }
    const root = renderSnapshot.store[copied.get(id)], world = shapeToPagePoint(snapshot, id, { x: 0, y: 0 })
    const local = records[parentId]?.typeName === 'shape' ? pageToShapePoint(snapshot, parentId, world) : world
    root.x = local.x; root.y = local.y; root.rotation = lineage(records, id).reduce((sum, shape) => sum + shape.rotation, 0) - parentRotation
    targets.set(id, root.id); return root.id
  }
  for (const binding of bindings) if (included.has(binding.fromId) && records[binding.fromId].type === 'arrow' && !included.has(binding.toId)) renderSnapshot.store[binding.id].toId = copyTarget(binding.toId)
  return renderSnapshot
}
