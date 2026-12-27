import { createConnectionContext, getConnectionGeometry } from '../../renderer/geometry.js'

const contains = (a, b) => b && a.x <= b.x && a.y <= b.y && a.x + a.w >= b.x + b.w && a.y + a.h >= b.y + b.h
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0
const order = (a, b) => compare(a.index || '', b.index || '') || compare(a.id, b.id)

// Geometry reports visible records; editing owns locks, groups and containment.
// Relationships are built once and maintained from the same runtime record diffs.
export function createSelectionTargets(index, pageId, initial = []) {
  const records = createConnectionContext(initial), widths = new Map(), widthCounts = new Map()
  let padding = 0
  function updateWidth(id, record) {
    const old = widths.get(id), connection = record && ['line', 'arrow'].includes(record.type)
    if (!connection && !old || connection && old?.props === record.props) return
    const width = connection ? getConnectionGeometry(record, records).width / 2 : 0
    if (old) { const count = widthCounts.get(old.width) - 1; if (count) widthCounts.set(old.width, count); else widthCounts.delete(old.width) }
    if (connection) { widths.set(id, { props: record.props, width }); widthCounts.set(width, (widthCounts.get(width) || 0) + 1) }
    else widths.delete(id)
    padding = Math.max(0, ...widthCounts.keys())
  }
  for (const record of initial) if (record.typeName === 'shape' && ['line', 'arrow'].includes(record.type)) updateWidth(record.id, record)
  function lineage(id) {
    const result = [], seen = new Set()
    for (let record = index.getRecord(id); record?.typeName === 'shape' && !seen.has(record.id); record = index.getRecord(record.parentId)) { seen.add(record.id); result.push(record) }
    return result
  }
  const isShown = chain => Boolean(chain.length) && chain.at(-1).parentId === pageId && chain.every(r => r.opacity !== 0)
  const selectable = chain => isShown(chain) && chain.every(r => !r.isLocked)
  function isSelectable(id) { return selectable(lineage(id)) }
  // On the page and not hidden, locked or not: what the right press may choose for the menu (#482).
  function isShownTarget(id) { return isShown(lineage(id)) }
  // An arrow can hold on to it: what it is in may be locked, only it itself may not.
  function isHoldable(id) { const chain = lineage(id); return isShown(chain) && !chain[0].isLocked }
  // The boxes of what is drawn over a thing where it stands, locked or not; what is in it is its own (#963).
  function over(id, counts) {
    const own = lineage(id).reverse(), box = index.getBounds(id)
    return !box ? [] : index.query(box).filter(key => {
      if (key === id) return false
      const chain = lineage(key)
      if (!isShown(chain)) return false
      if (counts && !counts(key)) return false
      chain.reverse()
      const parts = own.findIndex((record, i) => record !== chain[i])
      // parts >= 0 是框上面的东西，parts < 0 是框的子孙（也要让开），parts >= chain.length 是不相关的
      return (parts >= 0 && parts < chain.length && order(chain[parts], own[parts]) > 0) || parts < 0
    }).map(key => index.getBounds(key))
  }
  function validScope(id) { return id !== pageId && index.getRecord(id)?.type === 'group' && isSelectable(id) ? id : pageId }
  function target(id, scope = pageId) {
    let result = id
    for (const record of lineage(id)) {
      if (record.id === scope) break
      if (record.type === 'group') result = record.id
    }
    return result
  }
  function scopeFor(id, scope) {
    const ancestors = new Set(lineage(id).map(r => r.parentId))
    for (const record of lineage(scope)) if (record.type === 'group' && ancestors.has(record.id)) return record.id
    return pageId
  }
  function children(id) { return records.childIds(id).map(key => index.getRecord(key)).filter(r => r && isSelectable(r.id)).sort(order).map(r => r.id) }
  function roots(ids) {
    const selected = new Set(ids)
    return ids.filter(id => !lineage(id).slice(1).some(r => selected.has(r.id)))
  }
  // What a box touches, or with wrap encloses, anywhere on the page: each as itself
  // or as the group it is in, seen from the innermost group of the scope that has it
  // (isolated legacy, 2026-12-01, N13-N14): from inside a group what is outside it is
  // found too, and an enclosed member counts for its group. A frame itself must be
  // enclosed; its children may be touched, at page scope too (2026-11-26).
  function query(box, scope = pageId, wrap = false) {
    const within = new Set(lineage(scope).map(r => r.id)), found = new Set()
    for (const id of index.query(box)) {
      const chain = lineage(id)
      if (!selectable(chain) || (wrap || chain[0].type === 'frame') && !contains(box, index.getBounds(id))) continue
      // As target(id, scopeFor(id, scope)), the chain walked once: up to where it
      // meets what the scope is in, the outermost group passed is what counts.
      let result = id
      for (const record of chain) { if (within.has(record.id)) break; if (record.type === 'group') result = record.id }
      found.add(result)
    }
    return [...found]
  }
  // Where a selection is: the innermost group that has all of it in it, or the page.
  function commonScope(ids) {
    for (const record of ids.length ? lineage(ids[0]).slice(1) : []) if (record.type === 'group' && ids.every(id => lineage(id).slice(1).some(r => r.id === record.id))) return record.id
    return pageId
  }
  // 2026-11-26 native Tab/Shift+Tab observations: vertically overlapping items
  // form transitive rows, then run left-to-right (tall-frame overlap included).
  function readingOrder(scope = pageId) {
    const items = children(scope).map(id => ({ id, box: index.getBounds(id) })).filter(r => r.box)
      .sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x || order(index.getRecord(a.id), index.getRecord(b.id)))
    const rows = []
    for (const item of items) {
      let row = rows.at(-1)
      if (!row || item.box.y > row.bottom) { row = { bottom: -Infinity, items: [] }; rows.push(row) }
      row.bottom = Math.max(row.bottom, item.box.y + item.box.h); row.items.push(item)
    }
    return rows.flatMap(row => row.items.sort((a, b) => a.box.x - b.box.x || a.box.y - b.box.y || order(index.getRecord(a.id), index.getRecord(b.id))).map(r => r.id))
  }
  function neighbor(id, direction, scope = pageId) {
    const box = index.getBounds(id)
    if (!box) return null
    const center = b => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 }), origin = center(box)
    const axis = ['left', 'right'].includes(direction) ? 'x' : 'y', sign = ['left', 'up'].includes(direction) ? -1 : 1
    // Native Mod+Arrow chose the closer diagonal over the aligned distant item,
    // including directions beyond 45 degrees: a half-plane, Euclidean distance.
    return readingOrder(scope).filter(key => key !== id).map(key => ({ id: key, point: center(index.getBounds(key)) }))
      .filter(r => (r.point[axis] - origin[axis]) * sign > 0)
      .sort((a, b) => Math.hypot(a.point.x - origin.x, a.point.y - origin.y) - Math.hypot(b.point.x - origin.x, b.point.y - origin.y))[0]?.id || null
  }
  // The frames on the board itself that show, locked or not, with their names and boxes, read again after a change (#949).
  let framed = null
  const shownFrame = r => r?.type === 'frame' && r.opacity !== 0
  const frames = () => framed ??= records.childIds(pageId).map(key => index.getRecord(key)).filter(shownFrame)
    .map(r => ({ id: r.id, name: r.props.name, box: index.getBounds(r.id) }))
  return { frames, pageId, records, lineage, isSelectable, isShownTarget, isHoldable, over, validScope, scopeFor, commonScope, children, roots, target, query,
    readingOrder, neighbor,
    apply(changes) {
      records.applyChanges(changes); framed = null
      for (const id of new Set([...Object.keys(changes.added || {}), ...Object.keys(changes.updated || {}), ...Object.keys(changes.removed || {})])) if (index.getRecord(id)?.typeName === 'shape' || widths.has(id)) updateWidth(id, index.getRecord(id))
    },
    // Connection index bounds describe the center path. Expand the coarse query
    // by the incrementally cached widest half-stroke, then test exact geometry.
    candidates: box => index.query({ x: box.x - padding, y: box.y - padding, w: box.w + padding * 2, h: box.h + padding * 2 }).filter(isSelectable),
  }
}
