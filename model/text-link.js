import { MAX_HTTP_URL_BYTES } from './http-url.js'

const known = /^(?:https?|mailto|tel):/i

// Links inside text are data. Autolink and paste also keep other addresses
// (ftp, relative); they stay in the record but are never opened.
export function normalizeTextLink(value) {
  if (typeof value !== 'string' || /[\u0000-\u001f\u007f\\]/u.test(value) || new TextEncoder().encode(value).length > MAX_HTTP_URL_BYTES) return null
  const text = value.trim()
  if (!known.test(text) || /\s/u.test(text)) return null
  try {
    const url = new URL(text)
    if (url.username || url.password) return null
    if (/^https?:$/.test(url.protocol) ? !/^https?:\/\//i.test(text) || !url.hostname : !url.pathname) return null
    return url.href
  } catch { return null }
}

// What the link panel accepts: the address as typed, with https:// or mailto:
// added where they were left out. '' removes the link, null cannot be a link.
// Legacy put https:// before anything else, "javascript:…" and "" included.
export function textLinkFromInput(value) {
  const text = typeof value === 'string' ? value.trim() : null
  if (!text) return text
  // "host:8080" starts like a scheme but is an address with a port.
  const scheme = /^[a-z][a-z\d+.-]*:(?!\d)/i.test(text)
  if (text.startsWith('/') || scheme && !known.test(text)) return null
  const link = known.test(text) ? text : /^[^\s/@]+@[^\s/@]+$/.test(text) ? `mailto:${text}` : `https://${text}`
  return normalizeTextLink(link) ? link : null
}
