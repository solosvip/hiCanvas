import { createMediaImport } from '../../engine/index.js'
import { appError, appFault, appSaid } from '../app-language.js'
import { readVideoFile } from './video-file.js'
import { createMediaUploadAttempt } from './media-upload-attempt.js'
import { decodeImage } from './image-decode.js'

// The kinds of file that can be put on the board, in the order the old app's file chooser lists
// them (seen 2026-12-04, #400).
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml', 'image/gif', 'image/apng', 'image/avif']
export const VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime']
const extensions = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', apng: 'image/apng', avif: 'image/avif', svg: 'image/svg+xml', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime' }
function untilAborted(pending, signal) {
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
    pending.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort))
    if (signal.aborted) abort()
  })
}
// What stopped an import, for the note on its cleanup: its failure, or that it was cancelled.
const stopped = error => error?.message ? error : appSaid('importCancelled')
function fileType(file) { return file.type && file.type !== 'application/octet-stream' ? file.type : extensions[file.name?.split('.').at(-1).toLowerCase()] }
function readData(file, signal) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader(), abort = () => reader.abort()
    const done = error => { signal.removeEventListener('abort', abort); error ? reject(error) : resolve(reader.result) }
    reader.onload = () => done(); reader.onerror = () => done(appError('imageReadFailed')); reader.onabort = () => done(appError('imageReadCancelled'))
    signal.addEventListener('abort', abort, { once: true })
    try { signal.throwIfAborted(); reader.readAsDataURL(file) } catch (error) { done(error) }
  })
}
async function prepareImage(file, document, metadata, signal, request) {
  const mimeType = fileType(file), svg = mimeType === 'image/svg+xml', warnings = new Set()
  if (svg && !metadata.persistent) throw appFault('svg-preview', 'The read-only gallery cannot prepare SVGs; use the isolated interactive preview.')
  if (!file.size || file.size > (svg ? 2 : 20) * 1024 * 1024) throw appError(svg ? 'svgTooLarge' : 'imageTooLarge')
  let dataUrl = (await readData(file, signal)).replace(/^data:[^;]*;/, `data:${mimeType};`)
  signal.throwIfAborted()
  async function upload(purpose) {
    const result = await request({ purpose, dataUrl }, signal)
    for (const warning of result.warnings || []) warnings.add(warning)
    signal.throwIfAborted()
    return result
  }
  if (svg) {
    // Untrusted bytes are sent only to the sanitizer. No img/DOM receives
    // them, and cancelled/undecodable prepared bytes never reach final upload.
    dataUrl = (await upload('file-import-prepare')).dataUrl
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith(`data:${mimeType};base64,`)) throw appFault('svg-prepared', 'The prepared SVG is invalid.')
  } else {
    const bytes = atob(dataUrl.split(',')[1]), head = bytes.slice(0, 12)
    const valid = mimeType === 'image/png' || mimeType === 'image/apng' ? head.startsWith('\x89PNG\r\n\x1a\n') : mimeType === 'image/jpeg' ? head.startsWith('\xff\xd8') : mimeType === 'image/gif' ? /^GIF8[79]a/.test(head) : mimeType === 'image/webp' ? head.startsWith('RIFF') && head.endsWith('WEBP') : head.slice(4, 8) === 'ftyp'
    if (!valid) throw appError('imageMismatch')
  }
  const dimensions = await decodeImage(dataUrl, document, signal)
  let saved
  if (metadata.persistent) {
    saved = await upload('file-import')
  } else {
    // Read-only galleries have no server board. Raster signatures forbid an
    // SVG disguised as PNG even in their temporary memory-only replacements.
    saved = { src: dataUrl, mimeType, isAnimated: ['image/gif', 'image/apng', 'image/webp'].includes(mimeType) }
  }
  signal.throwIfAborted()
  return { ...dimensions, src: saved.src, name: file.name, mimeType: saved.mimeType, isAnimated: Boolean(saved.isAnimated), warnings: [...warnings] }
}

// Host adapter: file I/O and uploads only. Placement, replacement and the one
// atomic document transaction belong to createMediaImport, including paste.
export function createMediaUpload({ session, interaction, metadata, document, onError, onBusy = () => {} }) {
  const media = createMediaImport({ session, interaction, pageId: metadata.viewState.currentPageId }), lifecycle = new AbortController()
  let queued = 0, last = Promise.resolve(), disposed = false
  return {
    // One batch at a time, in the order they came: files dropped while another batch uploads wait
    // for it and its clean-up (#324), and are not lost (#400). Busy until the last one is done.
    // With none under way a batch starts at once, on the selection and view as they are then.
    importFiles(files, point, replaceId = null) {
      if (disposed || !files.length) return Promise.resolve(false)
      if (!queued++) onBusy(true)
      const start = () => importNow(files, point, replaceId)
      const turn = queued === 1 ? start() : last.then(start)
      last = turn.catch(() => false)
      return turn.finally(() => { if (!--queued && !disposed) onBusy(false) })
    },
    dispose() { disposed = true; lifecycle.abort() },
  }
  async function importNow(files, point, replaceId) {
    if (disposed) return false
    const supported = [...files].filter(file => [...IMAGE_TYPES, ...VIDEO_TYPES].includes(fileType(file)))
    const filtered = supported.length !== files.length
    if (!supported.length) { onError(appError('formatUnsupported')); return false }
    if (supported.length > 100) { onError(appError('tooManyFiles')); return false }
    const svgBytes = supported.filter(file => fileType(file) === 'image/svg+xml').reduce((sum, file) => sum + file.size, 0)
    if (svgBytes > 8 * 1024 * 1024) { onError(appError('svgBatchTooLarge')); return false }
    const signal = AbortSignal.any([lifecycle.signal, AbortSignal.timeout(60000)])
    let ticket, primaryError, committed = false
    const attempt = createMediaUploadAttempt({ metadata, fileCount: supported.length, signal, beginFields: () => ticket?.uploadGuard })
    const request = attempt.request
    try {
      ticket = media.begin({ point, replaceId })
      // The service checks the files against what it has: what was done a moment ago gets there first.
      await session.whenIdle()
      const items = [], warnings = new Set()
      for (const file of supported) {
        signal.throwIfAborted()
        if (IMAGE_TYPES.includes(fileType(file))) {
          const { warnings: notes, ...item } = await prepareImage(file, document, metadata, signal, request)
          for (const note of notes) warnings.add(note)
          items.push(item)
        }
        else {
          if (!metadata.persistent) throw appFault('video-preview', 'Upload videos in the isolated interactive preview.')
          const video = await readVideoFile(file, document, signal)
          const saved = await request({ dataUrl: video.dataUrl })
          items.push({ ...video, dataUrl: undefined, src: saved.src, mimeType: saved.mimeType })
        }
      }
      signal.throwIfAborted()
      if (disposed) return false
      await untilAborted(ticket.commit(items), signal)
      committed = true
      // The service's notes as it words them (#544), then this one's.
      if (filtered) warnings.add(appSaid('someFiltered'))
      if (!disposed && warnings.size) onError(appError('notes', [[...warnings]]))
      return true
    } catch (error) { primaryError = error; if (!disposed) onError(error); return false }
    finally {
      // Never use the already-aborted import signal for cleanup. The server
      // also handles lost upload/commit receipts and abandoned-window leases.
      if (attempt.hasToken() && !committed) {
        try {
          const result = await attempt.abort()
          if (result.remaining && !disposed) onError(appError('cleanupAfter', [stopped(primaryError)]))
        } catch { if (!disposed) onError(appError('cleanupAfter', [stopped(primaryError)])) }
      }
      ticket?.cancel()
    }
  }
}
