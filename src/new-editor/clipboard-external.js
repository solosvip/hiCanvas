import { createExternalClipboardContent, decodeClipboardContent, plainTextDocument, planUrlInsertion, EXTERNAL_CLIPBOARD_LIMITS as limits } from '../../engine/index.js'
import { hasClipboardType, parseExcalidrawClipboard } from './clipboard-excalidraw.js'
import { parseClipboardHtml } from './clipboard-html.js'
import { parseClipboardUrl } from './clipboard-url.js'
import { appError, appFault } from '../app-language.js'

const byteLength = text => new TextEncoder().encode(text).length

// Internal content retains its original adapter and larger attachment budget.
// Only the sanitized content envelope leaves this host for the editing layer.
export function parseExternalClipboard(formats, { document, plainText = false } = {}) {
  if (decodeClipboardContent(formats)) return formats
  const plain = formats?.['text/plain'] ?? '', html = plainText && plain ? '' : formats?.['text/html'] ?? ''
  if (typeof plain !== 'string' || typeof html !== 'string') throw appFault('clipboard-text', 'Clipboard formats need text data.')
  if (hasClipboardType(plain, 'hicanvas/clipboard')) throw appError('clipboardDamaged')
  if (/<(?:div|span)\s+data-tldraw(?:\s|=|>)/i.test(html)) throw appError('oldTldrawFormat')
  if (byteLength(plain) + byteLength(html) > limits.totalBytes || byteLength(html) > limits.htmlBytes) throw appError('externalTooLarge')
  const excal = parseExcalidrawClipboard(plain)
  if (excal) return { kind: 'external-content', placement: 'viewport-page', content: createExternalClipboardContent(excal.data), notice: excal.notice }
  if (byteLength(plain) > limits.plainBytes) throw appError('plainTooLarge')
  const parsed = { address: parseClipboardUrl({ 'text/plain': plain, 'text/html': html }, { document }) }
  if (html && !parsed.address) Object.assign(parsed, parseClipboardHtml(html, document))
  const address = parsed.address || parsed.url && { type: 'url', url: parsed.url, source: 'url' }
  if (address) return { kind: 'external-content', placement: 'viewport-page', content: createExternalClipboardContent(address), notice: planUrlInsertion(address.url, address).notice }
  // HTML without letters says nothing; the plain text next to it does.
  return { kind: 'external-content', placement: 'text', content: createExternalClipboardContent({ type: 'text', richText: parsed.richText || plainTextDocument(plain) }), notice: null }
}
