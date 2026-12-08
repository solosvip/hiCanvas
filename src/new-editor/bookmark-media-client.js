import { normalizeHttpUrl, normalizeBookmarkMetadata, normalizeBookmarkMedia } from '../../model/index.js'
import { decodeImage } from './image-decode.js'
import { appError, appSaid } from '../app-language.js'
import { serviceLanguageHeader } from '../service-language.js'

const previewLimit = Math.ceil((2 * 1024 * 1024 + 256 * 1024) / 3) * 4 + 65536
const fail = () => appError('bookmarkPictures', [], { code: 'upstream_failed' })
const mediaKeys = ['image', 'favicon']
const errorCodes = new Set(['invalid_request', 'invalid_url', 'request_too_large', 'unsupported_request_type', 'target_not_public', 'redirect_rejected', 'redirect_limit', 'upstream_too_large', 'unsupported_content_type', 'unsupported_encoding', 'invalid_html', 'rate_limited', 'metadata_busy', 'upstream_failed', 'metadata_timeout'])
function previewResult(value) {
  if (!value || Array.isArray(value) || typeof value !== 'object' || Object.keys(value).some(key => !['metadata', 'media', 'notices'].includes(key)) ||
    !Array.isArray(value.notices) || value.notices.length > 2 || value.notices.some(code => code !== 'media_unavailable')) throw fail()
  return value
}
function candidates(value) {
  if (!value || typeof value !== 'object' || Object.keys(value).length !== 2 || !mediaKeys.every(key => Object.hasOwn(value, key))) throw fail()
  for (const key of mediaKeys) {
    const item = value[key], allowed = item?.status === 'ready' ? ['status', 'dataUrl'] : item?.status === 'failed' ? ['status', 'code'] : ['status']
    if (!item || !['ready', 'absent', 'failed'].includes(item.status) || Object.keys(item).some(name => !allowed.includes(name))) throw fail()
  }
  return value
}
function imageSource(item, key) {
  const limit = key === 'image' ? 2 * 1024 * 1024 : 256 * 1024
  if (typeof item.dataUrl !== 'string' || item.dataUrl.length > Math.ceil(limit / 3) * 4 + 64) throw fail()
  const match = /^data:(image\/(?:png|jpeg|webp|gif|apng|avif|svg\+xml));base64,([A-Za-z0-9+/]+={0,2})$/.exec(item.dataUrl)
  if (!match || match[2].length % 4) throw fail()
  const bytes = atob(match[2]), head = bytes.slice(0, 12), type = match[1]
  if (!bytes.length || bytes.length > limit || btoa(bytes) !== match[2]) throw fail()
  const valid = type === 'image/svg+xml' || (type === 'image/png' || type === 'image/apng' ? head.startsWith('\x89PNG\r\n\x1a\n') : type === 'image/jpeg' ? head.startsWith('\xff\xd8') : type === 'image/gif' ? /^GIF8[79]a/.test(head) : type === 'image/webp' ? head.startsWith('RIFF') && head.endsWith('WEBP') : head.slice(4, 8) === 'ftyp')
  if (!valid) throw fail()
  // SVG bytes arrive only from preview's production sanitizer, never from a
  // supplied external URL or a trusted client flag. Final upload checks again.
  return item.dataUrl
}
async function readJson(response, signal, limit) {
  const length = response.headers.get('content-length')
  if (!/^application\/json(?:\s*;|\s*$)/i.test(response.headers.get('content-type') || '') ||
    length !== null && (!/^\d+$/.test(length) || Number(length) > limit)) { await response.body?.cancel(); throw fail() }
  const reader = response.body?.getReader()
  if (!reader) throw fail()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let bytes = 0, text = ''
  const abort = () => { void reader.cancel().catch(() => {}) }
  signal.addEventListener('abort', abort, { once: true })
  try {
    for (;;) {
      signal.throwIfAborted()
      const chunk = await reader.read()
      signal.throwIfAborted()
      if (chunk.done) break
      bytes += chunk.value.byteLength
      if (bytes > limit) throw fail()
      text += decoder.decode(chunk.value, { stream: true })
    }
    return JSON.parse(text + decoder.decode())
  } finally { signal.removeEventListener('abort', abort); await reader.cancel().catch(() => {}); reader.releaseLock() }
}

// This host owns DOM decoding and board-bound uploads, never placement or
// history. The returned release function is private to the preparation job.
// The new editor in the app (mount.js) and the preview page both use it (#410). The window's
// fetch is looked up as each request goes out, so a page that answers one itself is heard.
export function createBookmarkMediaClient({ boardId, actor, document, fetch: fetcher = (...args) => globalThis.fetch(...args), onNotice = () => {} }) {
  if (!/^[a-zA-Z0-9_-]+$/.test(boardId || '')) throw new TypeError('Explicit board ID required')
  return {
    async prepareMetadata(value, { signal: parent } = {}) {
      const signal = AbortSignal.any([...(parent ? [parent] : []), AbortSignal.timeout(60000)])
      signal.throwIfAborted()
      const url = normalizeHttpUrl(value)
      if (!url) throw Object.assign(fail(), { code: 'invalid_url' })
      const response = await fetcher('/api/bookmark/preview', { method: 'POST', credentials: 'omit', redirect: 'error', cache: 'no-store', signal,
        headers: { 'content-type': 'application/json', 'x-hicanvas-client': '1', ...serviceLanguageHeader() }, body: JSON.stringify({ url }) })
      const result = await readJson(response, signal, previewLimit)
      if (!response.ok) throw Object.assign(fail(), { code: errorCodes.has(result?.error?.code) ? result.error.code : 'upstream_failed' })
      previewResult(result)
      const metadata = normalizeBookmarkMetadata(result.metadata)
      const source = candidates(result.media), media = {}, decoded = [], notices = []
      for (const key of mediaKeys) {
        const item = source[key]
        media[key] = { status: item.status === 'absent' ? 'absent' : 'failed' }
        if (item.status !== 'ready') continue
        try {
          const dataUrl = imageSource(item, key)
          await decodeImage(dataUrl, document, signal)
          decoded.push({ key, dataUrl })
        } catch (error) { signal.throwIfAborted(); notices.push('media_unavailable') }
      }
      let importToken, cleanup
      const post = async (body, requestSignal) => {
        const reply = await fetcher(`/api/canvas/reference?conversation=${encodeURIComponent(boardId)}`, { method: 'POST', credentials: 'omit', redirect: 'error', cache: 'no-store',
          headers: { 'content-type': 'application/json', 'x-hicanvas-client': '1', 'x-hicanvas-actor': actor || 'http', ...serviceLanguageHeader() },
          body: JSON.stringify(body), signal: requestSignal, ...(body.purpose === 'file-import-abort' && { keepalive: true }) })
        const data = await readJson(reply, requestSignal, 65536)
        if (!reply.ok) throw fail()
        return data
      }
      const release = () => {
        if (!cleanup) cleanup = Promise.resolve().then(async () => {
          if (!importToken) return
          const data = await post({ purpose: 'file-import-abort', importToken }, AbortSignal.timeout(2000))
          if (data.remaining !== 0) throw fail()
        }).catch(error => { onNotice(appSaid('cleanupLeft')); throw error })
        return cleanup
      }
      try {
        signal.throwIfAborted()
        if (decoded.length) {
          // #204 intentionally uses the existing unguarded credential. #239
          // owns optional guard wiring for ordinary paste/file import.
          const started = await post({ purpose: 'file-import-begin', fileCount: decoded.length }, signal)
          if (typeof started.importToken !== 'string' || !started.importToken || started.importToken.length > 256) throw fail()
          importToken = started.importToken
          signal.throwIfAborted()
          for (const { key, dataUrl } of decoded) {
            const saved = await post({ purpose: 'file-import', importToken, dataUrl }, signal)
            const path = normalizeBookmarkMedia({ [key]: saved.src }, boardId)[key]
            signal.throwIfAborted()
            media[key] = { status: 'ready', src: path }
          }
        }
        return { metadata, media, release, notices }
      } catch (error) {
        try { await release() } catch { notices.push('cleanup_failed') }
        signal.throwIfAborted()
        // An upload-stage failure invalidates the entire batch; the job never
        // receives the first uploaded path as a partial replacement.
        return { metadata, media: null, release, notices: [...notices, 'upload_failed'] }
      }
    },
  }
}
