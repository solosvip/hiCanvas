import { CanvasEditError } from '../errors.js'
import { clipboardText } from './plain-text.js'
import { clipboardJson, validateClipboardContent, MAX_CLIPBOARD_BYTES } from './validate.js'

const escape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;')

// The data rides as base64, which no browser or app re-escapes, in the marker attribute.
function toBase64(text) {
  const bytes = new TextEncoder().encode(text)
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}
const fromBase64 = data => new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(data), c => c.charCodeAt(0)))

// Other apps get the words alone (./plain-text.js): as plain text, and shown in the HTML, whose
// outer element carries the objects for hiCanvas, out of sight (#429). The words' lines are
// lines there too, leading spaces kept.
export function encodeClipboardContent(content) {
  const valid = validateClipboardContent(content), text = clipboardText(valid)
  const lines = text ? text.split('\n').map(line => `<div>${line ? escape(line).replace(/^ +/, run => '&nbsp;'.repeat(run.length)) : '<br>'}</div>`) : []
  return { 'text/plain': text, 'text/html': `<div data-hicanvas-clipboard="${toBase64(clipboardJson(valid))}">${lines.join('')}</div>` }
}

// Read back from the system clipboard the HTML may have a charset tag or a fragment wrapper in
// front, the attributes another order or quotes (#404). Anything else in front is not ours.
// A comment ends at its first -->, so a crafted run of comments cannot make the search explode.
const LEAD = String.raw`^\s*(?:(?:<meta\b[^>]*>|<!--(?:(?!-->)[\s\S])*-->|<(?:html|body)\b[^>]*>)\s*)*`
const MARKER = new RegExp(LEAD + String.raw`<div\b[^>]*?\sdata-hicanvas-clipboard\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>\x60]+))`)

// This recognizes only our own marker/type. External HTML/text and legacy
// data-tldraw payloads belong to #176, rather than an implicit fallback here.
export function decodeClipboardContent(formats) {
  if (!formats || typeof formats !== 'object') return null
  const html = formats['text/html'], plain = formats['text/plain']
  const marked = typeof html === 'string' && html.includes('data-hicanvas-clipboard')
  let json = plain
  if (marked) {
    if (html.length > MAX_CLIPBOARD_BYTES * 6) throw new CanvasEditError('剪贴板内容超过大小上限。')
    const match = html.match(MARKER), data = match && (match[1] ?? match[2] ?? match[3])
    if (!data || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) throw new CanvasEditError('内部剪贴板HTML封装无效。')
    try { json = fromBase64(data) } catch { throw new CanvasEditError('内部剪贴板HTML封装无效。') }
  }
  if (typeof json !== 'string') return null
  if (new TextEncoder().encode(json).length > MAX_CLIPBOARD_BYTES) throw new CanvasEditError('剪贴板内容超过大小上限。')
  let value
  try { value = JSON.parse(json) } catch {
    if (marked) throw new CanvasEditError('内部剪贴板JSON无效。')
    return null
  }
  if (!marked && value?.type !== 'hicanvas/clipboard') return null
  return validateClipboardContent(value)
}
