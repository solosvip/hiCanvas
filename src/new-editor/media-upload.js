import { createMediaImport, withCleanupFailed } from '../../engine/index.js'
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
function fileType(file) { return file.type && file.type !== 'application/octet-stream' ? file.type : extensions[file.name?.split('.').at(-1).toLowerCase()] }
function readData(file, signal) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader(), abort = () => reader.abort()
    const done = error => { signal.removeEventListener('abort', abort); error ? reject(error) : resolve(reader.result) }
    reader.onload = () => done(); reader.onerror = () => done(new Error('图片读取失败。')); reader.onabort = () => done(new Error('图片读取已取消。'))
    signal.addEventListener('abort', abort, { once: true })
    try { signal.throwIfAborted(); reader.readAsDataURL(file) } catch (error) { done(error) }
  })
}
async function prepareImage(file, document, metadata, signal, request) {
  const mimeType = fileType(file), svg = mimeType === 'image/svg+xml', warnings = new Set()
  if (svg && !metadata.persistent) throw new Error('只读图鉴没有 SVG 准备能力，请使用隔离交互预览。')
  if (!file.size || file.size > (svg ? 2 : 20) * 1024 * 1024) throw new Error(svg ? 'SVG 需要非空且不超过 2 MiB。' : '图片需要非空且不超过 20 MB。')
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
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith(`data:${mimeType};base64,`)) throw new Error('SVG 准备结果无效。')
  } else {
    const bytes = atob(dataUrl.split(',')[1]), head = bytes.slice(0, 12)
    const valid = mimeType === 'image/png' || mimeType === 'image/apng' ? head.startsWith('\x89PNG\r\n\x1a\n') : mimeType === 'image/jpeg' ? head.startsWith('\xff\xd8') : mimeType === 'image/gif' ? /^GIF8[79]a/.test(head) : mimeType === 'image/webp' ? head.startsWith('RIFF') && head.endsWith('WEBP') : head.slice(4, 8) === 'ftyp'
    if (!valid) throw new Error('图片损坏或文件头与格式不符。')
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
    if (!supported.length) { onError(new Error('文件格式暂不支持，未导入。')); return false }
    if (supported.length > 100) { onError(new Error('一次最多导入 100 个媒体文件。')); return false }
    const svgBytes = supported.filter(file => fileType(file) === 'image/svg+xml').reduce((sum, file) => sum + file.size, 0)
    if (svgBytes > 8 * 1024 * 1024) { onError(new Error('一批 SVG 合计不能超过 8 MiB。')); return false }
    const signal = AbortSignal.any([lifecycle.signal, AbortSignal.timeout(60000)])
    let ticket, primaryError, committed = false
    const attempt = createMediaUploadAttempt({ metadata, fileCount: supported.length, signal, beginFields: () => ticket?.uploadGuard })
    const request = attempt.request
    try {
      ticket = media.begin({ point, replaceId })
      const items = [], warnings = new Set()
      for (const file of supported) {
        signal.throwIfAborted()
        if (IMAGE_TYPES.includes(fileType(file))) {
          const { warnings: notes, ...item } = await prepareImage(file, document, metadata, signal, request)
          for (const note of notes) warnings.add(note)
          items.push(item)
        }
        else {
          if (!metadata.persistent) throw new Error('视频上传请使用隔离交互预览。')
          const video = await readVideoFile(file, document, signal)
          const saved = await request({ dataUrl: video.dataUrl })
          items.push({ ...video, dataUrl: undefined, src: saved.src, mimeType: saved.mimeType })
        }
      }
      signal.throwIfAborted()
      if (disposed) return false
      await untilAborted(ticket.commit(items), signal)
      committed = true
      if (filtered) warnings.add('部分文件格式暂不支持，已过滤。')
      if (!disposed && warnings.size) onError(new Error([...warnings].join('；')))
      return true
    } catch (error) { primaryError = error; if (!disposed) onError(error); return false }
    finally {
      // Never use the already-aborted import signal for cleanup. The server
      // also handles lost upload/commit receipts and abandoned-window leases.
      if (attempt.hasToken() && !committed) {
        try {
          const result = await attempt.abort()
          if (result.remaining && !disposed) onError(new Error(withCleanupFailed(primaryError?.message || '导入已取消')))
        } catch { if (!disposed) onError(new Error(withCleanupFailed(primaryError?.message || '导入已取消'))) }
      }
      ticket?.cancel()
    }
  }
}
