import { preflightCanvasExport, renderCanvasExport } from '../../renderer/index.js'
import { createMediaUploadAttempt } from './media-upload-attempt.js'
import { bytesDataUrl } from './data-url.js'
import { appFault } from '../app-language.js'

// Format is one capability setting, shared by preflight, rendering and upload.
// Its final value follows the separately measured SVG sanitizer pixel evidence.
// The new editor's host (#465) and the preview page both use it. A board is named as the local
// service names it: a generated id, or `legacy` for the first board kept from before.
export function createFlattenUpload({ metadata, document, host, format }) {
  if (!metadata.persistent || !/^(legacy|[0-9a-f-]{36})$/.test(metadata.conversationId) || !['svg', 'png'].includes(format)) {
    throw appFault('flatten-setup', 'Flattening needs an isolated board and an output format.')
  }
  return Object.freeze({ format,
    preflight: preflightCanvasExport,
    render: (snapshot, options) => renderCanvasExport(snapshot, { ...options, document, host }),
    // One attempt (one import token) covers every part of a flatten.
    begin({ signal, fileCount, guard }) {
      if (!Number.isSafeInteger(fileCount) || fileCount < 1 || fileCount > 100) throw appFault('flatten-count', 'The number of flattened uploads is invalid.')
      const attempt = createMediaUploadAttempt({ metadata, fileCount, signal, beginFields: () => guard })
      return Object.freeze({
        async upload(result) {
          signal.throwIfAborted()
          const drawn = result.bytes instanceof Uint8Array && result.bytes.length && result.mime === (format === 'svg' ? 'image/svg+xml' : 'image/png')
          if (!drawn) throw appFault('flatten-render', 'The flattened render is invalid.')
          let dataUrl = bytesDataUrl(result.mime, result.bytes)
          const warnings = new Set(result.warnings || [])
          if (format === 'svg') {
            const prepared = await attempt.request({ purpose: 'file-import-prepare', dataUrl })
            signal.throwIfAborted()
            // The same kind of data address as the one sent (an SVG, checked above).
            const same = typeof prepared.dataUrl === 'string' && prepared.dataUrl.startsWith(`data:${result.mime};base64,`)
            if (!same) throw appFault('flatten-svg', 'The prepared SVG is invalid.')
            dataUrl = prepared.dataUrl
            for (const warning of prepared.warnings || []) warnings.add(warning)
          }
          const saved = await attempt.request({ purpose: 'file-import', dataUrl })
          signal.throwIfAborted()
          const prefix = `/c/${metadata.conversationId}/assets/`
          const named = typeof saved.src === 'string' && saved.src.startsWith(prefix)
            && new RegExp(`^[a-zA-Z0-9_-]+-media-import-[a-zA-Z0-9_-]+\\.${format}$`).test(saved.src.slice(prefix.length))
          const same = saved.mimeType === result.mime && saved.w === result.width && saved.h === result.height && saved.isAnimated === false
          if (!named || !same) throw appFault('flatten-receipt', 'The flattened upload does not match the board, size or format.')
          for (const warning of saved.warnings || []) warnings.add(warning)
          return { src: saved.src, w: saved.w, h: saved.h, mimeType: saved.mimeType, isAnimated: false, warnings: [...warnings] }
        },
        abort: attempt.abort,
      })
    },
  })
}
