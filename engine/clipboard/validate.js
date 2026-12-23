import { createCanvasStore } from '../../model/index.js'
import { CanvasEditError } from '../errors.js'
import { validateRelationships } from '../relationships.js'
import { validateClipboardResources } from './resource-data.js'
import { editError } from '../words.js'

export const CLIPBOARD_TYPE = 'hicanvas/clipboard'
export const CLIPBOARD_VERSION = 1
export const CLIPBOARD_PAGE = 'page:clipboard'
export const MAX_CLIPBOARD_RECORDS = 10000
export const MAX_CLIPBOARD_BYTES = 32 * 1024 * 1024

export function clipboardJson(value) {
  let json
  try { json = JSON.stringify(value) } catch (cause) { throw editError('clipboard.notData', [], { cause }) }
  if (typeof json !== 'string' || new TextEncoder().encode(json).length > MAX_CLIPBOARD_BYTES) throw editError('clipboard.tooLarge')
  return json
}

// Full validation, not sanitization: malformed input is rejected as a whole.
// A temporary MIT Store checks the same record schema as the paste command.
export function validateClipboardContent(value) {
  if (!value || value.type !== CLIPBOARD_TYPE || value.version !== CLIPBOARD_VERSION) throw editError('clipboard.unsupportedFormat')
  for (const key of ['shapes', 'bindings', 'assets', 'rootIds', 'resources']) if (!Array.isArray(value[key])) throw editError('clipboard.badLists')
  validateClipboardResources(value.resources, value.missing)
  const count = value.shapes.length + value.bindings.length + value.assets.length
  if (!value.shapes.length || count > MAX_CLIPBOARD_RECORDS || !value.rootIds.length || value.rootIds.length > value.shapes.length) {
    throw editError('clipboard.badCount')
  }
  if (!value.origin || typeof value.origin.boardId !== 'string' || value.origin.boardId.length > 512 || !value.origin.parents
    || typeof value.origin.parents !== 'object' || Array.isArray(value.origin.parents)) throw editError('clipboard.badOrigin')
  const content = JSON.parse(clipboardJson(value)), ids = new Set(), roots = new Set(content.rootIds)
  if (roots.size !== content.rootIds.length || [...roots].some(id => typeof id !== 'string')) throw editError('clipboard.badRoots')
  for (const [key, type] of [['shapes', 'shape'], ['assets', 'asset'], ['bindings', 'binding']]) for (const record of content[key]) {
    if (record?.typeName !== type || typeof record.id !== 'string' || !record.id.startsWith(`${type}:`) || ids.has(record.id)) {
      throw editError('clipboard.badRecord')
    }
    ids.add(record.id)
  }
  const shapes = new Map(content.shapes.map(r => [r.id, r])), assets = new Set(content.assets.map(r => r.id))
  for (const id of roots) if (!shapes.has(id) || typeof content.origin.parents[id] !== 'string') throw editError('clipboard.missingRoot')
  for (const shape of shapes.values()) {
    if (roots.has(shape.id) ? shape.parentId !== CLIPBOARD_PAGE : !shapes.has(shape.parentId)) throw editError('clipboard.brokenParents')
    if (shape.props?.assetId && !assets.has(shape.props.assetId)) throw editError('clipboard.missingAsset')
  }
  for (const binding of content.bindings) if (!shapes.has(binding.fromId) || !shapes.has(binding.toId)) throw editError('clipboard.brokenBindings')
  // Copies go into the store: in development the store freezes what it holds, and callers
  // still rewrite the returned content's resource addresses (#412).
  const store = createCanvasStore()
  try {
    const records = structuredClone([...content.assets, ...content.shapes, ...content.bindings])
    store.put([{ id: CLIPBOARD_PAGE, typeName: 'page', name: 'Clipboard', index: 'a1', meta: {} }, ...records])
    validateRelationships(store, CLIPBOARD_PAGE)
  } catch (error) { throw new CanvasEditError(String(error?.message || error).split('\n')[0]) }
  finally { store.dispose() }
  return content
}
