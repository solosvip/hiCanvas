import { appError, appFault } from '../app-language.js'

// The image sink only writes. Object packets, clipboard reads and rollback
// belong to other capabilities and never enter this adapter. `asPressed`: the picture is drawn
// first, which may take longer than the page may write after the key (./as-pressed.js, #835).
export function createCopyImageClipboard({
  navigator = globalThis.navigator, ClipboardItem = globalThis.ClipboardItem, Blob = globalThis.Blob, asPressed = act => act(),
} = {}) {
  const availability = ({ format = 'png' } = {}) => format === 'svg'
    ? typeof navigator?.clipboard?.writeText === 'function' ? null : 'clipboard-unavailable'
    : typeof navigator?.clipboard?.write === 'function' && typeof ClipboardItem === 'function' && typeof Blob === 'function' ? null : 'clipboard-unavailable'
  async function write(result, { format, signal } = {}) {
    signal?.throwIfAborted()
    const mime = format === 'svg' ? 'image/svg+xml' : 'image/png'
    const whole = ['svg', 'png'].includes(format) && result?.status === 'complete' && result.mime === mime && result.bytes instanceof Uint8Array
    if (!whole || !result.bytes.length) throw appFault('copy-image-result', 'The copied image result is incomplete.')
    if (availability({ format })) throw appError('copyUnsupported')
    // #211 legacy v0.0.106 private writes: one text/plain SVG; PNG supplied
    // two identical payloads. Keep the standard PNG type.
    if (format === 'svg') {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(result.bytes)
      signal?.throwIfAborted()
      await asPressed(() => navigator.clipboard.writeText(text))
    } else {
      const item = new ClipboardItem({ 'image/png': new Blob([result.bytes], { type: 'image/png' }) })
      signal?.throwIfAborted()
      await asPressed(() => navigator.clipboard.write([item]))
    }
  }
  return Object.freeze({ write, availability })
}
