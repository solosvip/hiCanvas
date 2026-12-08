import { normalizeHttpUrl, normalizeBookmarkMetadata, normalizeBookmarkMedia } from '../model/index.js'
import { editError } from './words.js'

// The same eligibility/basis is used by the command and asynchronous intent.
// Records, not selection or revision, decide whether a prepared result is stale.
export function bookmarkTarget(store, id, pageId) {
  const shape = store.get(id), chain = [], seen = new Set()
  if (shape?.typeName !== 'shape' || shape.type !== 'bookmark' || !normalizeHttpUrl(shape.props.url) || shape.meta?.cowartHtmlDraft
    || shape.meta?.cowartHtmlDraftAssetUrl) throw editError('bookmark.selectEditable')
  let record = shape
  while (record?.typeName === 'shape') {
    if (seen.has(record.id) || record.isLocked || record.opacity === 0) throw editError('bookmark.lockedOrHidden')
    seen.add(record.id); chain.push(record); record = store.get(record.parentId)
  }
  if (record?.typeName !== 'page' || pageId && record.id !== pageId) throw editError('bookmark.offBoard')
  const asset = store.get(shape.props.assetId)
  if (asset?.typeName !== 'asset' || asset.type !== 'bookmark') throw editError('bookmark.noAsset')
  return { shape, asset, records: [...chain, asset, record] }
}

export function bookmarkPlan(store, command) {
  const { shape, asset } = bookmarkTarget(store, command.id)
  if (asset.id !== command.assetId || shape.props.url !== command.sourceUrl) throw editError('bookmark.addressChanged', [], { code: 'conflict' })
  const changingUrl = command.type === 'set_bookmark_url'
  const url = changingUrl ? normalizeHttpUrl(command.url) : shape.props.url
  if (!url) throw editError('fullUrl')
  const metadata = command.metadata === null && changingUrl ? null : normalizeBookmarkMetadata(command.metadata)
  const media = command.media === undefined ? {} : normalizeBookmarkMedia(command.media)
  if (changingUrl && url === shape.props.url) return null
  if (!changingUrl && !metadata.title && !metadata.description && !Object.keys(media).length) return null
  const src = new URL(metadata?.url || url); src.hash = ''
  const props = changingUrl
    ? { ...asset.props, src: src.href, title: metadata?.title || '', description: metadata?.description || '', image: '', favicon: '', ...media }
    : { ...asset.props, src: src.href, title: metadata.title || asset.props.title, description: metadata.description || asset.props.description, ...media }
  // The old card recorded 300×320 even for a broken image. Grow only when a
  // new local preview is saved and the currently stored size is 300×46.
  const grow = media.image && media.image !== asset.props.image && shape.props.w === 300 && shape.props.h === 46
  const height = grow ? 320 : shape.props.h
  if (!changingUrl && !grow && Object.keys(props).every(key => props[key] === asset.props[key])) return null
  return { shape, asset, props, url, height }
}
