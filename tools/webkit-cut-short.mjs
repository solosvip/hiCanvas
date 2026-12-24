// Whether `text` is WebKit's word for something of the app's own that leaving the page cut short; `origin` is that of
// the page being left, null when none is. A read under /api/ (#622); of a picture on the board, read for a smaller
// copy of it or asked how long it is; of that copy; and what is asked of the browser's cache, where the copies are
// kept (#809). The app takes each of these failures itself, WebKit writes them down as errors all the same.
const ownRead = /^\/(api|(c\/[^/]+\/)?(page-)?assets)\//
export function cutShort(text, origin) {
  if (origin && /^Cache API operation failed: ?Context is stopped$/.test(text)) return true
  const [, by, address] = /^(Fetch API c|C)annot load (\S+) due to access control checks\.?$/.exec(text) ?? []
  if (!origin || !address) return false
  try {
    const url = new URL(address)
    return url.origin === origin && (by === 'C' ? url.protocol === 'blob:' : ownRead.test(url.pathname))
  } catch { return false }
}
