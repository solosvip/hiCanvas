import { react } from '@tldraw/state'
import { createPersistenceFeedback } from '../persistenceFeedback.js'
import { offerNavigationGuard } from '../canvasNavigation.js'
import { appError, appSaid, appWords, describe } from '../app-language.js'
import { followLanguage } from './language.js'

// While something is not saved, the old app's notice and its 「重试保存」 button
// (src/persistenceFeedback.js), and the same guards before leaving (#397). Measured in the old app
// beside the new one (tools/renderer-preview/host-check.mjs, the service not answering): the same
// notice, and a failed board save tried again every 500 ms (503 and 505 ms apart) until it goes
// through; here the wait grows after each failure (ADR 0020). As src/editor/App.jsx does, while the
// board is in a version conflict 「重试保存」 leaves the board alone and leaving is refused.
// The selection and the view fail and recover on their own beats (side-state.js); closing the
// window asks first while anything is unsaved (beforeunload); the desktop app's
// window.hiCanvasPrepareNavigation waits for the board to be saved before it switches boards or
// closes, and refuses while it is not; the board menu waits the same way (prepareNavigation, #446).
// An export under way would be broken off by leaving (#907): once all is saved, that is asked about.
const RETRY_AFTER_MS = 500
// A service that answers every save with an error is not asked twice a second for ever: after
// each retry that fails, the next waits twice as long, up to this.
const RETRY_AT_MOST_MS = 5000

// Whether the save notice already says what the runtime's error says: work held back carries
// the very same error object the runtime reports (engine/runtime), so others keep their line.
export const noticeShows = runtime => runtime.pending !== null && runtime.lastError === runtime.pending.error

// `session` is the editor runtime; the notice goes into `notices`, in the 界面语言 `language()`, said
// again as it changes; `onRetry` saves the selection,
// the view and a page's edited words again at once; `alsoUnsaved()` says whether a page's edited words
// are not saved yet, `exporting()` whether an export is under way. Returns { report(kind, error), dispose }: `report` hears how the selection
// ('selection'), view ('view') and edited page ('html') saves go, an error while one fails, null once
// saved; a page's error is said in the notice, as the old one's.
export function guardSaves({
  host, notices = host, session, onRetry = () => {}, alsoUnsaved = () => false, exporting = () => false, breakOff = () => {}, language = () => 'zh-cn',
}) {
  const view = host.ownerDocument.defaultView
  let timer = null, retries = 0, disposed = false
  // Said leave in the box below: the browser's own question on the way out is not put on top of it,
  // until something else is done on the page (a board's delete asks first, and may be called off).
  let leaving = false
  const stayed = () => { leaving = false }
  const acts = ['pointerdown', 'keydown']
  for (const type of acts) view.addEventListener(type, stayed, true)
  const unsaved = () => {
    const { pending, isSubmitting, isGestureActive } = session.state.get()
    return pending !== null || isSubmitting || isGestureActive || alsoUnsaved() || !leaving && exporting()
  }
  // Only work kept because the service did not answer is sent again; work that no longer fits
  // the server's version waits for the backup first (#398).
  const unanswered = () => session.state.get().pending?.reason === 'unsaved'
  function retryBoard() {
    if (disposed || !unanswered()) return
    try { session.retry().catch(() => {}) } catch { /* 手势进行中：松手时一起存。 */ }
  }
  function retryLater() {
    timer = null
    retries++
    retryBoard()
  }
  const feedback = createPersistenceFeedback(notices, () => { retryBoard(); onRetry() }, unsaved, { language })
  const stopRelabelling = followLanguage('new editor save feedback language', language, () => feedback.relabel())
  const stopWatching = react('new editor save feedback', () => {
    const { pending, isSubmitting, isGestureActive } = session.state.get()
    if (pending) feedback.failed('canvas')
    else {
      feedback.saved('canvas')
      retries = 0
    }
    // Set once per wait: other people's changes arriving meanwhile do not push it back.
    if (pending?.reason !== 'unsaved' || isSubmitting || isGestureActive) {
      clearTimeout(timer)
      timer = null
    } else if (timer === null) timer = setTimeout(retryLater, Math.min(RETRY_AFTER_MS * 2 ** retries, RETRY_AT_MOST_MS))
  })
  // Read as it is by those outside the host (the desktop shell, the board menu: #546, #541), what
  // refuses is said in the 界面语言 now; its wording stays on it, to be said again where it is shown.
  // The shell, which asks in a box of its own with buttons that say what they do, passes `asked`
  // and is handed the words; the board menu has the page ask.
  const prepareNavigation = ({ asked = false } = {}) => waitForSaves().catch(error => {
    throw Object.assign(new Error(describe(error, language()), { cause: error }), { code: error.code, wording: error.wording })
  }).then(() => askToLeave(asked))
  // Saying no is not a failure: whoever asked hears `stayed` and shows nothing.
  function askToLeave(asked) {
    if (!exporting()) return undefined
    const { message, leave, stay } = appWords(language()).exports.leaving
    if (asked) return { message, leave, stay }
    if (!view.confirm(message)) throw Object.assign(new Error(message), { stayed: true })
    leaving = true
    return undefined
  }
  async function waitForSaves() {
    await session.whenIdle()
    if (unanswered()) {
      try { await session.retry() } catch { /* 还没存上：下面照实说。 */ }
      await session.whenIdle()
    }
    const { pending, isGestureActive } = session.state.get()
    // The old app's words: leaving waits for what is being changed, and its save refuses while the
    // board is in a version conflict.
    if (isGestureActive) throw appError('changedWhileSaving')
    if (pending?.reason === 'unsaved') throw appError('unsaved', [pending.error?.message ? pending.error : appSaid('noReply')])
    if (pending) throw appError('conflictFirst')
  }
  // The shell's window, closed, keeps its page running: told the person is going, what is under way stops (#907).
  const withdraw = offerNavigationGuard(view, prepareNavigation, () => {
    leaving = true
    breakOff()
  })
  return {
    prepareNavigation,
    report(kind, error) {
      if (error) feedback.failed(kind, kind === 'html' ? error : undefined)
      else feedback.saved(kind)
    },
    dispose() {
      disposed = true
      stopWatching()
      stopRelabelling()
      clearTimeout(timer)
      feedback.dispose()
      withdraw()
      for (const type of acts) view.removeEventListener(type, stayed, true)
    },
  }
}
