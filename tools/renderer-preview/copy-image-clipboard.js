// The image sink only writes. Object packets, clipboard reads and rollback
// belong to other capabilities and never enter this adapter.
export function createCopyImageClipboard({ navigator = globalThis.navigator, ClipboardItem = globalThis.ClipboardItem, Blob = globalThis.Blob } = {}) {
  const availability = ({ format = 'png' } = {}) => format === 'svg'
    ? typeof navigator?.clipboard?.writeText === 'function' ? null : 'clipboard-unavailable'
    : typeof navigator?.clipboard?.write === 'function' && typeof ClipboardItem === 'function' && typeof Blob === 'function' ? null : 'clipboard-unavailable'
  async function write(result, { format, signal } = {}) {
    signal?.throwIfAborted()
    if (!['svg', 'png'].includes(format) || result?.status !== 'complete' || result.mime !== (format === 'svg' ? 'image/svg+xml' : 'image/png') || !(result.bytes instanceof Uint8Array) || !result.bytes.length) throw new Error('复制的图像结果不完整。')
    if (availability({ format })) throw new Error('当前环境不能写入这种剪贴板格式。')
    // #211 legacy v0.0.106 private writes: one text/plain SVG; PNG supplied
    // two identical payloads. Keep the standard PNG type.
    if (format === 'svg') {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(result.bytes)
      signal?.throwIfAborted()
      await navigator.clipboard.writeText(text)
    } else {
      const item = new ClipboardItem({ 'image/png': new Blob([result.bytes], { type: 'image/png' }) })
      signal?.throwIfAborted()
      await navigator.clipboard.write([item])
    }
  }
  return Object.freeze({ write, availability })
}
