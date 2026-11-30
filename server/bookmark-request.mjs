import { BookmarkError, bookmarkReference } from './bookmark-address.mjs'
import { createBookmarkConnection } from './bookmark-connection.mjs'

const redirectStatuses = new Set([301, 302, 303, 307, 308])
function header(response, name) {
  const values = []
  for (let index = 0; index < response.rawHeaders.length; index += 2) {
    if (response.rawHeaders[index].toLowerCase() === name) values.push(response.rawHeaders[index + 1])
  }
  if (values.length > 1) throw new BookmarkError('upstream_failed', 502)
  return values[0]
}

// Every resource repeats the pinned DNS/IP/TLS checks and shares the caller's
// absolute deadline. Alternatives for one slot share its byte budget.
export function createBookmarkRequest(boundary) {
  const open = createBookmarkConnection(boundary)
  return async function request(initial, { signal, check, limit, accept, consume, budget = { received: 0 } }) {
    let url = initial
    const visited = new Set()
    for (let hop = 0; ; hop++) {
      check()
      if (visited.has(url.href)) throw new BookmarkError('redirect_rejected')
      visited.add(url.href)
      const { response, close } = await open(url, signal, { accept })
      try {
        check()
        const encoding = header(response, 'content-encoding')
        if (encoding && encoding.trim().toLowerCase() !== 'identity') throw new BookmarkError('unsupported_encoding')
        const length = header(response, 'content-length')
        if (length !== undefined && (!/^\d+$/.test(length) || Number(length) > limit - budget.received)) throw new BookmarkError('upstream_too_large')
        if (redirectStatuses.has(response.statusCode)) {
          if (hop >= 3) throw new BookmarkError('redirect_limit')
          const location = header(response, 'location')
          if (!location) throw new BookmarkError('redirect_rejected')
          let target
          try { target = bookmarkReference(location, url) } catch { throw new BookmarkError('redirect_rejected') }
          if (url.protocol === 'https:' && target.protocol !== 'https:') throw new BookmarkError('redirect_rejected')
          if (response.readableLength > limit - budget.received) throw new BookmarkError('upstream_too_large')
          url = target
          continue
        }
        if (response.statusCode !== 200) throw new BookmarkError('upstream_failed', 502)
        const type = header(response, 'content-type')
        if (!type || header(response, 'content-disposition')) throw new BookmarkError('unsupported_content_type')
        const consumer = consume(type, url.href)
        for await (const chunk of response) {
          check()
          budget.received += chunk.length
          if (budget.received > limit) throw new BookmarkError('upstream_too_large')
          consumer.write(chunk)
          if (consumer.done) break
        }
        check()
        const result = consumer.finish()
        check()
        return result
      } finally {
        // Account for bytes already buffered even if the headers rejected the
        // resource. Never keep reading a rejected body to measure its length.
        budget.received += response.readableLength
        close()
      }
    }
  }
}
