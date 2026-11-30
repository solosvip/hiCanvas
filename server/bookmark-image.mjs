import { BookmarkError, bookmarkReference } from './bookmark-address.mjs'
import { decodeImageUpload } from './image-upload.mjs'
import { decodeSvgUpload } from './svg-sanitize.mjs'

const types = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/apng', 'image/avif', 'image/svg+xml'])
const failureCodes = new Set(['invalid_url', 'target_not_public', 'redirect_rejected', 'redirect_limit', 'upstream_too_large', 'unsupported_encoding', 'unsupported_content_type', 'metadata_timeout'])
const priorities = {
  image: ['og:image:secure_url', 'og:image', 'twitter:image'],
  favicon: ['icon', 'shortcut icon', 'apple-touch-icon'],
}

export async function readBookmarkMedia(context, candidates, base) {
  const media = {}, notices = []
  for (const [key, kinds] of Object.entries(priorities)) {
    const budget = { received: 0 }, tried = new Set()
    let result = { status: 'absent' }
    const ordered = kinds.flatMap(kind => candidates.filter(candidate => candidate.kind === kind))
    for (const { value } of ordered) {
      if (tried.has(value)) continue
      tried.add(value)
      result = await readBookmarkImage({ ...context, budget }, value, base, key)
      if (result.status === 'ready' || result.code === 'metadata_timeout') break
    }
    if (result.status === 'failed') notices.push('media_unavailable')
    media[key] = result
  }
  return { media, notices }
}

export async function readBookmarkImage({ request, signal, check, budget }, candidate, base, key) {
  const limit = key === 'image' ? 2 * 1024 * 1024 : 256 * 1024
  try {
    check()
    const target = bookmarkReference(candidate, base)
    if (new URL(base).protocol === 'https:' && target.protocol !== 'https:') throw new BookmarkError('redirect_rejected')
    const dataUrl = await request(target, { signal, check, limit, budget, accept: [...types].join(', '), consume(type) {
      const mime = type.split(';')[0].trim().toLowerCase()
      if (!types.has(mime)) throw new BookmarkError('unsupported_content_type')
      const chunks = []
      return {
        write(chunk) { chunks.push(chunk) },
        finish() {
          const bytes = Buffer.concat(chunks)
          const input = `data:${mime};base64,${bytes.toString('base64')}`
          let decoded
          try { decoded = mime === 'image/svg+xml' ? decodeSvgUpload(input) : decodeImageUpload(input) }
          catch { throw new BookmarkError('invalid_image') }
          // Sanitization can expand XML. The returned sanitized bytes must
          // satisfy the same per-slot cap before any bytes enter the browser.
          if (decoded.bytes.length > limit) throw new BookmarkError('upstream_too_large')
          return `data:${decoded.mimeType};base64,${decoded.bytes.toString('base64')}`
        },
      }
    } })
    return { status: 'ready', dataUrl }
  } catch (error) {
    // Cancellation belongs to the whole job. An exhausted shared deadline is
    // a failed slot, allowing an already completed sibling to survive.
    if (signal.aborted && signal.reason?.code !== 'metadata_timeout') throw signal.reason
    return { status: 'failed', code: failureCodes.has(error?.code) ? error.code : 'invalid_image' }
  }
}
