import { normalizeHttpUrl, resolveEmbedUrl, isEmbedServiceAvailable } from '../model/index.js'
import { editError, editSaid } from './words.js'

// A pure plan: no metadata fetch, browser node or frame permissions cross this
// seam. Only the existing renderer constructor can grant iframe capabilities.
export function planUrlInsertion(value, { source = 'url', serviceId = null } = {}) {
  if (!['url', 'iframe', 'dialog'].includes(source)) throw editError('embed.unknownSource')
  const url = normalizeHttpUrl(value)
  if (!url) throw editError('fullUrl')
  const embed = resolveEmbedUrl(url)
  if (source === 'dialog' && !isEmbedServiceAvailable(serviceId)) throw editError('embed.unavailable')
  if (source === 'dialog' && (!embed || embed.id !== serviceId)) throw editError('embed.wrongService')
  // The isolated legacy paste probe intentionally creates a bookmark for a
  // tldraw URL; the explicit iframe/dialog entry still creates its embed. A service
  // taken off 创建嵌入 (#443) makes a bookmark whichever way its address comes.
  const useEmbed = embed && isEmbedServiceAvailable(embed.id) && !(source === 'url' && embed.id === 'G05')
  const notice = source === 'iframe' && !useEmbed
    ? Object.freeze({ source: 'clipboard', ...editSaid('embed.bookmarkFallback'), counts: Object.freeze({ bookmarkFallbacks: 1 }) })
    : null
  return Object.freeze({ type: useEmbed ? 'embed' : 'bookmark', url: useEmbed ? embed.url : url,
    size: useEmbed ? embed.size : Object.freeze([300, 46]), serviceId: useEmbed ? embed.id : null, notice })
}

export function planUrlConversion(shape, to) {
  if (!['bookmark', 'embed'].includes(to) || !['bookmark', 'embed'].includes(shape?.type) || shape.type === to) throw editError('embed.convertKinds')
  if (shape.meta?.cowartHtmlDraft === true || shape.meta?.cowartHtmlDraftAssetUrl || !normalizeHttpUrl(shape.props.url)) throw editError('embed.generated')
  if (to === 'bookmark') return Object.freeze({ type: to, url: normalizeHttpUrl(shape.props.url), size: Object.freeze([300, 46]) })
  const embed = resolveEmbedUrl(shape.props.url)
  if (!embed || !isEmbedServiceAvailable(embed.id)) throw editError('embed.noService')
  return Object.freeze({ type: to, url: embed.url, size: embed.size })
}
