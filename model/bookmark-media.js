// New media writes contain only host-uploaded board resource paths. Existing
// snapshots may retain remote images; this validator never migrates old data.
export function normalizeBookmarkMedia(value, boardId) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(value))) throw new TypeError('Invalid bookmark media')
  const result = {}
  let boundBoard = boardId
  for (const key of Object.keys(value)) {
    if (!['image', 'favicon'].includes(key)) throw new TypeError('Invalid bookmark media field')
    const path = value[key]
    if (path === '') { result[key] = ''; continue }
    if (typeof path !== 'string' || path.length > 1024) throw new TypeError('Invalid bookmark media path')
    const match = /^\/c\/([a-zA-Z0-9_-]+)\/assets\/([a-zA-Z0-9_-]+-media-import-[a-zA-Z0-9_.-]+)$/.exec(path)
    if (!match || match[2].includes('..') || boundBoard !== undefined && match[1] !== boundBoard) throw new TypeError('Invalid bookmark media path')
    boundBoard ??= match[1]
    result[key] = path
  }
  return result
}
