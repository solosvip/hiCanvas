import { react } from '@tldraw/state'
import { bookmarkTarget, bookmarkPlan } from '../bookmarks.js'
import { normalizeBookmarkMedia } from '../../model/index.js'
import { withCleanupFailed } from './cleanup-notice.js'
import { editSaid, saidOf } from '../words.js'

// Why a page's details could not be read, by the code the service or the runtime gives (the
// sentences are the table's bookmark.failed); any other is upstream_failed.
const failures = new Set([
  'target_not_public', 'invalid_url', 'redirect_rejected', 'redirect_limit', 'upstream_too_large', 'unsupported_content_type',
  'unsupported_encoding', 'invalid_html', 'rate_limited', 'metadata_busy', 'metadata_timeout', 'conflict',
])
export function bookmarkFailure(error) {
  const code = failures.has(error?.code) ? error.code : 'upstream_failed'
  return { code, ...editSaid(`bookmark.failed.${code}`) }
}

// The preparation queue is bounded and session-local. A ready result waits for
// user gestures, then submits exactly once at the latest confirmed revision.
export function createBookmarkJobs({ session, pageId, boardId, read, change, port, onEvent }) {
  const jobs = new Map()
  let disposed = false, scheduled = false
  // What to tell the person: something said (words.js), its message and how to say it.
  const notice = said => {
    if (!disposed) change({ lastNotice: Object.freeze({ source: 'bookmark', ...saidOf(said) }) })
  }
  // What to tell of a job. One begun by pasted embed code that became a bookmark says that too: its
  // notice takes the place of the paste's own, which alone said so (#761).
  const told = (job, said) => {
    if (!job.insteadOfEmbed) return said
    const unread = said.code && said.stage !== 'commit'
    return editSaid('bookmark.insteadOfEmbed', [unread ? editSaid('bookmark.unread') : saidOf(said)])
  }
  const notify = () => { if (!disposed) change({ bookmarkJobs: Object.freeze([...jobs.values()].map(job => Object.freeze({ id: job.id, phase: job.phase, kind: job.kind }))) }) }
  function current(job) { return jobs.get(job.id) === job && (!disposed || job.phase === 'submitting') }
  function valid(job) {
    try {
      const target = bookmarkTarget(session.store, job.id, pageId)
      return JSON.stringify(target.records) === job.basis
    } catch { return false }
  }
  function finish(job, status, data = {}) {
    if (!current(job)) return
    jobs.delete(job.id)
    clearTimeout(job.timer)
    void Promise.resolve().then(() => job.release?.()).then(() => job.resolve({ status, ...data }), () => {
      if (!disposed) notice(withCleanupFailed(saidOf(told(job, data.message ? data : job.mediaNotice || editSaid('bookmark.ended')))))
      job.resolve({ status, ...data, cleanupFailed: true })
    })
    onEvent?.(job, status, data); notify()
  }
  function cancel(id) {
    const job = jobs.get(id)
    if (!job || job.phase === 'submitting') return false
    job.controller.abort(); finish(job, 'cancelled'); return true
  }
  function pulse() {
    if (disposed || scheduled || ![...jobs.values()].some(job => job.phase === 'ready')) return
    scheduled = true
    queueMicrotask(() => { scheduled = false; void pump() })
  }
  async function pump() {
    const runtime = session.state.get(), state = read()
    if (disposed || runtime.isSubmitting || runtime.isGestureActive || state.mode !== 'idle' || state.temporaryTool || state.clipboardBusy || state.textEditing || state.imageAltEditing || state.croppingId) return
    const job = [...jobs.values()].find(item => item.phase === 'ready')
    if (!job) return
    if (!valid(job)) { cancel(job.id); return }
    try {
      if (!bookmarkPlan(session.store, job.command)) {
        finish(job, 'unchanged')
        if (job.mediaNotice) notice(told(job, job.mediaNotice))
        else if (job.kind !== 'auto') notice(editSaid('bookmark.unchanged'))
        return
      }
      job.phase = 'submitting'; onEvent?.(job, 'submitting'); notify()
      const reply = await session.commitCommands([job.command], { expectedRevision: session.state.get().revision })
      finish(job, 'applied', { reply })
      if (job.mediaNotice) notice(told(job, job.mediaNotice))
    } catch (error) {
      if (current(job)) {
        const failure = bookmarkFailure(error), committing = job.phase === 'submitting'
        // A lost acknowledgement can follow an accepted write. The runtime
        // refreshes the host's fact; never present this as a failed fetch.
        finish(job, 'failed', { ...failure, stage: committing ? 'commit' : 'prepare' })
        notice(told(job, committing ? editSaid('bookmark.unconfirmed') : failure))
      }
    } finally { pulse() }
  }
  function start({ id, url, metadata, kind = 'refresh', insteadOfEmbed = false }) {
    if (disposed) return Promise.resolve({ status: 'unavailable' })
    const existing = jobs.get(id)
    if (existing?.phase === 'submitting') return Promise.resolve({ status: 'unavailable' })
    cancel(id)
    if (jobs.size >= 4) {
      notice(told({ insteadOfEmbed }, editSaid('bookmark.tooMany')))
      return Promise.resolve({ status: 'unavailable' })
    }
    const target = bookmarkTarget(session.store, id, pageId), controller = new AbortController()
    let resolve
    const promise = new Promise(yes => { resolve = yes })
    const job = { id, kind, insteadOfEmbed, controller, resolve, basis: JSON.stringify(target.records), phase: 'fetching' }
    job.timer = setTimeout(() => {
      if (!current(job) || job.phase === 'submitting') return
      controller.abort()
      const failure = bookmarkFailure({ code: 'metadata_timeout' })
      finish(job, 'failed', { ...failure, stage: 'prepare' })
      notice(told(job, failure))
    }, 60000)
    job.timer.unref?.()
    const command = { type: kind === 'url' ? 'set_bookmark_url' : 'set_bookmark_metadata', id, assetId: target.asset.id, sourceUrl: target.shape.props.url, ...(kind === 'url' && { url }) }
    jobs.set(id, job); onEvent?.(job, 'fetching'); notify()
    void (async () => {
      try {
        const preparing = metadata !== null && typeof port.prepareMetadata === 'function'
        const result = metadata === null && kind === 'url' ? null : await port[preparing ? 'prepareMetadata' : 'fetchMetadata'](url || target.shape.props.url, { signal: controller.signal })
        if (!current(job)) {
          // The host may complete despite AbortSignal. Its private cleanup
          // still runs, but a late result must not replace a newer UI notice.
          if (preparing) await Promise.resolve().then(() => result?.release?.()).catch(() => {})
          return
        }
        let media
        if (preparing) {
          if (typeof result?.release !== 'function') throw new TypeError('Invalid bookmark preparation')
          job.release = result.release
          if (result.media === null) job.mediaNotice = editSaid('bookmark.imagesNotSaved')
          if (result.media !== null) {
            if (!result.media || Object.keys(result.media).length !== 2) throw new TypeError('Invalid bookmark preparation')
            const patch = {}
            for (const key of ['image', 'favicon']) {
              const item = result.media[key]
              if (item?.status === 'ready') patch[key] = item.src
              else if (item?.status === 'absent') patch[key] = ''
              else if (item?.status === 'failed') job.mediaNotice = editSaid('bookmark.someImagesNotRead')
              else throw new TypeError('Invalid bookmark preparation')
            }
            media = normalizeBookmarkMedia(patch, boardId || undefined)
          }
        }
        if (!valid(job)) { cancel(id); return }
        job.command = { ...command, metadata: preparing ? result.metadata : result, ...(media && { media }) }; job.phase = 'ready'
        onEvent?.(job, 'ready'); notify(); pulse()
      } catch (error) {
        if (!current(job)) return
        const failure = bookmarkFailure(error)
        finish(job, 'failed', failure)
        notice(told(job, failure))
      }
    })()
    return promise
  }
  const stop = react('bookmark preparation runtime', () => { session.state.get(); pulse() })
  return {
    start, cancel, pulse,
    applyChanges() { for (const job of [...jobs.values()]) if (job.phase !== 'submitting' && !valid(job)) cancel(job.id) },
    dispose() {
      if (disposed) return
      stop()
      for (const job of [...jobs.values()]) {
        // The host may already have accepted this transaction. Only its final
        // result determines which uploaded files are protected for history.
        if (job.phase === 'submitting') continue
        job.controller.abort(); finish(job, 'cancelled')
      }
      disposed = true
    },
  }
}
