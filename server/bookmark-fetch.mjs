import { BookmarkError, bookmarkTarget } from './bookmark-address.mjs'
import { createBookmarkRequest } from './bookmark-request.mjs'
import { createBookmarkHead } from './bookmark-head.mjs'
import { readBookmarkMedia } from './bookmark-image.mjs'

export function createBookmarkFetcher({ boundary, now = () => performance.now(), setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  const request = createBookmarkRequest(boundary)
  const active = new Set()
  let accepted = []
  let closed = false

  async function load(urlValue, { signal } = {}, preview = false) {
    const url = bookmarkTarget(urlValue)
    if (signal?.aborted) throw new BookmarkError('metadata_cancelled',499)
    if (closed || active.size >= 4) throw new BookmarkError('metadata_busy',503)
    const started = now()
    accepted = accepted.filter(time => time > started - 60000)
    if (accepted.length >= 20) throw new BookmarkError('rate_limited',429)
    accepted.push(started)
    const controller = new AbortController()
    const cancel = () => controller.abort(new BookmarkError('metadata_cancelled',499))
    signal?.addEventListener('abort',cancel,{once:true})
    active.add(controller)
    const timer = setTimer(() => controller.abort(new BookmarkError('metadata_timeout',504)),5000)
    const check = () => {
      if (now() - started >= 5000 && !controller.signal.aborted) controller.abort(new BookmarkError('metadata_timeout',504))
      if (controller.signal.aborted) throw controller.signal.reason
    }
    try {
      const context = { request, signal: controller.signal, check }
      const result = await request(url, { ...context, limit: 1024 * 1024, accept: 'text/html', consume(type, finalUrl) {
        if (type.split(';')[0].trim().toLowerCase() !== 'text/html') throw new BookmarkError('unsupported_content_type')
        return createBookmarkHead(type, finalUrl, { preview })
      } })
      if (!preview) return result
      return { metadata: result.metadata, ...await readBookmarkMedia(context, result.candidates, result.finalUrl) }
    } catch (error) {
      if (controller.signal.aborted) throw controller.signal.reason
      throw error instanceof BookmarkError ? error : new BookmarkError('upstream_failed',502)
    } finally {
      clearTimer(timer)
      signal?.removeEventListener('abort',cancel)
      active.delete(controller)
    }
  }
  return {
    fetch: (url, options) => load(url, options),
    preview: (url, options) => load(url, options, true),
    close() { closed=true; for (const controller of active) controller.abort(new BookmarkError('metadata_cancelled',499)) },
  }
}
