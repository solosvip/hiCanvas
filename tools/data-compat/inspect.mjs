// What the data check reads in a board's snapshot (#583): how many records of each kind it has,
// which files it points at, and how two readings of it differ. Only kinds, ids and field names come
// out of here, never a value: the boards are a person's own, and the report may be pasted anywhere.

// "shape:geo", "asset:image", "binding:arrow", "page", "document".
export const recordKind = record => record?.type ? `${record.typeName}:${record.type}` : String(record?.typeName)

export function recordCounts(snapshot) {
  const counts = {}
  for (const record of Object.values(snapshot?.store ?? {})) counts[recordKind(record)] = (counts[recordKind(record)] ?? 0) + 1
  return counts
}

export const shapeCount = snapshot => Object.values(snapshot?.store ?? {}).filter(record => record?.typeName === 'shape').length

// How many shapes the arrow keys can move: neither they nor anything they are in is locked (#857).
export function movableShapes(snapshot) {
  const store = snapshot?.store ?? {}
  const locked = record => Boolean(record) && (record.isLocked === true || locked(store[record.parentId]))
  return Object.values(store).filter(record => record?.typeName === 'shape' && !locked(record)).length
}

// Where a reference is: a file the board's service hands out (`path`, to ask it for), inside the
// record (`inline`), on the internet (`external`, never fetched), or written some other way.
export function place(value, boardId) {
  if (typeof value !== 'string' || value === '') return { where: 'none' }
  if (value.startsWith('data:')) return { where: 'inline' }
  if (/^https?:\/\//i.test(value)) return { where: 'external' }
  if (value.startsWith('/c/')) return { where: 'local', path: value }
  if (value.startsWith('/assets/') || value.startsWith('/page-assets/')) return { where: 'local', path: `/c/${encodeURIComponent(boardId)}${value}` }
  return { where: 'other' }
}

// Every file reference in the board: [{ kind, recordId, ...place }], and the shapes whose asset
// record is not in the board (`dangling`).
export function boardReferences(snapshot, boardId) {
  const store = snapshot?.store ?? {}, found = [], dangling = []
  for (const record of Object.values(store)) {
    if (record?.typeName === 'asset') {
      if (record.type === 'bookmark') {
        found.push({ kind: 'bookmark-image', recordId: record.id, ...place(record.props?.image, boardId) })
        found.push({ kind: 'bookmark-icon', recordId: record.id, ...place(record.props?.favicon, boardId) })
      } else found.push({ kind: record.type, recordId: record.id, ...place(record.props?.src, boardId) })
    }
    if (record?.typeName !== 'shape') continue
    const assetId = record.props?.assetId
    if (typeof assetId === 'string' && !store[assetId]) dangling.push({ recordId: record.id })
    if (record.type === 'embed' && record.meta?.cowartHtmlDraft === true) {
      found.push({ kind: record.meta.cowartFilm ? 'film' : 'page', recordId: record.id, ...place(record.meta.cowartHtmlDraftAssetUrl, boardId) })
    }
  }
  return { references: found.filter(item => item.where !== 'none'), dangling }
}

const equalNumber = (a, b, tolerance) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= tolerance

// The field paths where `a` and `b` differ ("x", "props.w", "meta"), numbers within `tolerance`
// counted equal. Arrays are compared whole.
export function changedFields(a, b, { tolerance = 1e-6, prefix = '' } = {}) {
  if (a === b || equalNumber(a, b, tolerance)) return []
  const plain = value => value && typeof value === 'object' && !Array.isArray(value)
  if (!plain(a) || !plain(b)) return Array.isArray(a) && Array.isArray(b) && a.length === b.length
    && a.every((item, i) => !changedFields(item, b[i], { tolerance }).length) ? [] : [prefix || '(整条)']
  const fields = []
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    fields.push(...changedFields(a[key], b[key], { tolerance, prefix: prefix ? `${prefix}.${key}` : key }))
  }
  return fields
}

// How `after` differs from `before`: the records that came or went (kinds counted), and the ones
// changed with the field paths that did. The schema is compared whole.
export function snapshotDifference(before, after, options) {
  const a = before?.store ?? {}, b = after?.store ?? {}, added = {}, removed = {}, changed = []
  for (const [id, record] of Object.entries(a)) {
    if (!Object.hasOwn(b, id)) { removed[recordKind(record)] = (removed[recordKind(record)] ?? 0) + 1; continue }
    const fields = changedFields(record, b[id], options)
    if (fields.length) changed.push({ id, kind: recordKind(record), fields })
  }
  for (const [id, record] of Object.entries(b)) if (!Object.hasOwn(a, id)) added[recordKind(record)] = (added[recordKind(record)] ?? 0) + 1
  const schema = changedFields(before?.schema, after?.schema).length > 0
  return { added, removed, changed, schema, same: !Object.keys(added).length && !Object.keys(removed).length && !changed.length && !schema }
}

// Counts that differ between two readings: { kind: [here, there] }.
export function countDifference(here, there) {
  const result = {}
  for (const kind of new Set([...Object.keys(here), ...Object.keys(there)])) {
    if ((here[kind] ?? 0) !== (there[kind] ?? 0)) result[kind] = [here[kind] ?? 0, there[kind] ?? 0]
  }
  return result
}
