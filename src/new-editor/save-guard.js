import { react } from '@tldraw/state'
import { createPersistenceFeedback } from '../persistenceFeedback.js'

// While something is not saved, the old app's notice and its 「重试保存」 button
// (src/persistenceFeedback.js), and the same guards before leaving (#397). As observed in the
// old app (src/editor/App.jsx, saveCanvas): a failed board save is tried again 500 ms later, and
// again, until it goes through; the selection and the view fail and recover on their own beats
// (side-state.js); closing the window asks first while anything is unsaved (beforeunload), and
// the desktop app's window.hiCanvasPrepareNavigation waits for the board to be saved before it
// switches boards or closes, refusing while it is not (src/canvasNavigation.js).
const RETRY_AFTER_MS = 500

// `session` is the editor runtime; `onRetry` saves the selection and view again at once.
// Returns { report(kind, error), dispose }: `report` hears how the selection ('selection') and
// view ('view') saves go, an error while one fails and null once it is saved.
export function guardSaves({ host, session, onRetry = () => {} }) {
  const view = host.ownerDocument.defaultView
  let timer = null, disposed = false
  const unsaved = () => {
    const { pending, isSubmitting, isGestureActive } = session.state.get()
    return pending !== null || isSubmitting || isGestureActive
  }
  // Unsaved work goes with the next save; how that went shows in the session's state.
  function retryBoard() {
    if (disposed || !session.state.get().pending) return
    try { session.retry().catch(() => {}) } catch { /* 手势进行中：松手时一起存。 */ }
  }
  const feedback = createPersistenceFeedback(host, () => { retryBoard(); onRetry() }, unsaved)
  const stopWatching = react('new editor save feedback', () => {
    const { pending, isSubmitting, isGestureActive } = session.state.get()
    if (pending) feedback.failed('canvas')
    else feedback.saved('canvas')
    clearTimeout(timer)
    // Work kept because the service did not answer is sent again by itself; work that no
    // longer fits the server's version waits for the backup first (#398).
    if (pending?.reason === 'unsaved' && !isSubmitting && !isGestureActive) timer = setTimeout(retryBoard, RETRY_AFTER_MS)
  })
  async function prepareNavigation() {
    await session.whenIdle()
    if (session.state.get().pending) {
      try { await session.retry() } catch { /* 还没存上：下面照实说。 */ }
      await session.whenIdle()
    }
    const { pending, isGestureActive } = session.state.get()
    if (isGestureActive) throw new Error('保存期间画板又有修改，请稍后再切换。')
    if (pending) throw new Error(`画板修改尚未保存：${pending.error?.message || '本机服务没有答复'}`)
  }
  view.hiCanvasPrepareNavigation = prepareNavigation
  return {
    report(kind, error) {
      if (error) feedback.failed(kind)
      else feedback.saved(kind)
    },
    dispose() {
      disposed = true
      stopWatching()
      clearTimeout(timer)
      feedback.dispose()
      if (view.hiCanvasPrepareNavigation === prepareNavigation) delete view.hiCanvasPrepareNavigation
    },
  }
}
