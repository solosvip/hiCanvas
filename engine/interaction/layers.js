import { atom } from '@tldraw/state'
import { isEqual } from '@tldraw/utils'
import { getSlidesPages, isSlidesContainer, isSlidesPage } from '../slides-layout.js'
import { isGeneratedHtmlEmbed } from '../generated-html.js'
import { linkedWords, richTextWords } from './shape-words.js'
import { createLayerSelection } from './layer-selection.js'
import { createLayerEditing } from './layer-editing.js'

const nameLimit = 40
const metaKeys = ['hicanvasName', 'cowartAiSlides', 'cowartAiImageHolder', 'cowartAiFilmHolder', 'cowartAiDraftHolder',
  'cowartFilm', 'cowartHtmlDraft', 'cowartHtmlDraftAssetUrl']

const kindOf = shape => {
  if (shape.type === 'frame') {
    if (shape.meta?.cowartAiSlides === true) return 'slides'
    if (shape.meta?.cowartAiImageHolder === true) return 'ai-image'
    if (shape.meta?.cowartAiDraftHolder === true) return shape.meta.cowartAiFilmHolder === true ? 'ai-film' : 'ai-draft'
    return 'frame'
  }
  if (shape.type === 'embed') return isGeneratedHtmlEmbed(shape) ? (shape.meta?.cowartFilm === true ? 'film' : 'page') : 'embed'
  return shape.type
}
const cleanText = text => text.replace(/\s+/g, ' ').trim()
const named = value => typeof value === 'string' ? value.trim() : ''
const withoutExtension = name => name.replace(/\.[^./\\]+$/, '')
const mediaAsset = (store, shape) => ['image', 'video'].includes(shape.type) && typeof shape.props?.assetId === 'string'
  ? store.get(shape.props.assetId) : null
function wordsOf(shape) {
  const raw = shape.props?.richText ? richTextWords(shape.props.richText) : typeof shape.props?.text === 'string' ? shape.props.text : ''
  const clean = cleanText(raw)
  return clean ? [...clean].slice(0, nameLimit).join('') : ''
}
function nameOf(store, shape, asset) {
  const own = named(shape.type === 'frame' ? shape.props?.name : shape.meta?.hicanvasName)
  if (own) return own
  const file = named(asset?.props?.name)
  const base = withoutExtension(file)
  if (base) return base
  const words = wordsOf(shape)
  if (words) return words
  const assetForLink = typeof shape.props?.assetId === 'string' ? store.get(shape.props.assetId) : null
  return cleanText(linkedWords(shape, assetForLink) ?? '')
}

const byIndex = (a, b) => a.index < b.index ? -1 : a.index > b.index ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0

function buildRows(store) {
  const records = store.allRecords(), page = records.find(record => record.typeName === 'page')
  if (!page) return Object.freeze([])
  const byParent = new Map()
  for (const record of records) {
    if (record.typeName !== 'shape') continue
    if (!byParent.has(record.parentId)) byParent.set(record.parentId, [])
    byParent.get(record.parentId).push(record)
  }
  const rows = []
  const walk = (parentId, depth) => {
    const all = byParent.get(parentId) || []
    let children
    if (isSlidesContainer(store.get(parentId))) {
      const pages = getSlidesPages(store.get(parentId), all), shown = new Set(pages.map(entry => entry.id))
      children = [...pages, ...all.filter(entry => !shown.has(entry.id)).sort((a, b) => byIndex(b, a))]
    } else children = [...all].sort((a, b) => byIndex(b, a))
    for (const shape of children) {
      const asset = mediaAsset(store, shape), kids = byParent.get(shape.id)?.length ?? 0
      rows.push(Object.freeze({
        id: shape.id, parentId: shape.parentId, type: shape.type, kind: kindOf(shape), name: nameOf(store, shape, asset),
        depth, hidden: shape.opacity === 0, locked: shape.isLocked === true, kids,
        src: asset && typeof asset.props?.src === 'string' ? asset.props.src : null,
      }))
      if (kids) walk(shape.id, depth + 1)
    }
  }
  walk(page.id, 0)
  return Object.freeze(rows)
}

function shapeAffects(before, after, store) {
  if (!before || !after) return true
  for (const key of ['type', 'parentId', 'index', 'isLocked', 'opacity']) if (before[key] !== after[key]) return true
  for (const key of metaKeys) if ((before.meta?.[key] ?? null) !== (after.meta?.[key] ?? null)) return true
  if ((before.props?.name ?? '') !== (after.props?.name ?? '')) return true
  if ((before.props?.text ?? '') !== (after.props?.text ?? '')) return true
  if (!isEqual(before.props?.richText ?? null, after.props?.richText ?? null)) return true
  if ((before.props?.url ?? '') !== (after.props?.url ?? '')) return true
  if ((before.props?.assetId ?? null) !== (after.props?.assetId ?? null)) return true
  if (before.x !== after.x || (before.props?.w ?? null) !== (after.props?.w ?? null)) {
    if (isSlidesContainer(store.get(before.parentId)) || isSlidesContainer(store.get(after.parentId))) return true
  }
  return false
}
function affects(changes, store) {
  for (const record of Object.values(changes.added || {})) if (record.typeName === 'shape' || record.typeName === 'asset') return true
  for (const record of Object.values(changes.removed || {})) if (record.typeName === 'shape' || record.typeName === 'asset') return true
  for (const [before, after] of Object.values(changes.updated || {})) {
    if (after?.typeName === 'asset' || before?.typeName === 'asset') return true
    if ((after?.typeName === 'shape' || before?.typeName === 'shape') && shapeAffects(before, after, store)) return true
  }
  return false
}

// The layer list as one table, topmost first (#979). Changes that cannot change a row (dragging,
// resizing, styles) leave the very same array in place; additions and removals, nesting, stack order,
// locks, opacity, names, media, words and links rebuild it.
export function createLayers(context) {
  const { session } = context
  const version = atom('canvas layers version', 0)
  let built = false, cached = null
  function get() {
    version.get()
    if (!built) { cached = buildRows(session.store); built = true }
    return cached
  }
  // Out of date, it is only marked so, and built again when next read: a closed list costs nothing.
  function apply(changes) {
    if (!built || !affects(changes, session.store)) return
    built = false
    version.set(version.get() + 1)
  }
  return { get, apply, ...createLayerSelection(context), ...createLayerEditing(context) }
}

// The interaction API's layer methods, each refusing once closed.
export function layerApi(context, assertActive) {
  return {
    getLayers() { assertActive(); return context.layers.get() },
    selectLayers(ids) { assertActive(); return context.layers.selectLayers(ids) },
    renameShape(id, name) { assertActive(); return context.layers.renameShape(id, name) },
    setHidden(ids, hidden) { assertActive(); return context.layers.setHidden(ids, hidden) },
    placeShapes(ids, targetId, where) { assertActive(); return context.layers.placeShapes(ids, targetId, where) },
  }
}
