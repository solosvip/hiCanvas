import { react } from '@tldraw/state'
import { isEqual } from '@tldraw/utils'
import { backupCanvas } from '../backupCanvas.js'

// Work the service will not take as it is (a version conflict, or a refusal): back it up first,
// then load the latest board (#398). The old app's notice, words and order (src/editor/App.jsx,
// showSaveConflict; seen beside this one in tools/renderer-preview/host-check.mjs): 「加载最新画布」
// only once a backup holds exactly what the board shows, edits after it ask for a new one, and
// a load that fails keeps the work on screen. Loading forgets this window's undo history, as
// the old app clears its own: undoing a change the conflict touched would only fail. Seen in the
// old app (2026-12-04): the backup is hicanvas-unsaved-<time>.json holding what the window shows,
// and after loading ⌘Z changes nothing; it then keeps its 「尚未保存」 notice and moves the view
// back to the origin, which this one does not (feature list, H14).
const ASK = '请先备份，再加载最新画布。'
const CONFLICT = `画布已被其他操作更新，当前修改尚未保存。${ASK}`
const BACKED_UP = '备份已保存到下载目录。现在可以加载最新画布。'
const CHANGED_DURING_BACKUP = '备份已保存；画布又有新修改，请再次备份后加载最新画布。'
const BACK_UP_AGAIN = '画布又有新修改，请再次备份后加载最新画布。'

const stuckOf = state => ['conflict', 'rejected'].includes(state.pending?.reason) ? state.pending : null
// The old app has no refusal of this kind: it sends the whole board. The service's reason, then
// the same request.
const askFor = pending => pending.reason === 'conflict' ? CONFLICT
  : `本机服务没有收下当前修改：${String(pending.error?.message || '').replace(/[。.]$/, '')}。${ASK}`

// `session` is the editor runtime, the notice goes first into `notices`, `forgetHistory()`
// clears this window's undo history on the service, and `backup(store)` saves the records and
// resolves to them. Returns the function that takes the notice down for good.
export function offerConflictBackup({ notices, session, forgetHistory, backup = backupCanvas }) {
  const document = notices.ownerDocument
  let notice = null, asked = null, message = null, save = null, reload = null, backedUp = null, disposed = false
  const button = label => {
    const element = document.createElement('button')
    element.type = 'button'
    element.textContent = label
    return element
  }
  // Whether the last backup holds what the board shows now. Store listeners speak a frame
  // late, so each step that relies on it looks at the records themselves.
  const holdsBoard = () => backedUp !== null && isEqual(backedUp, session.store.getStoreSnapshot().store)
  const busy = () => {
    const { isGestureActive, isSubmitting } = session.state.get()
    return isGestureActive || isSubmitting
  }
  const backUpAgain = () => {
    backedUp = null
    reload.disabled = true
    message.textContent = BACK_UP_AGAIN
  }
  // A button turned off while it has the keyboard's focus drops it; hand it back once done.
  const keepFocus = (pressed, had) => {
    if (had && pressed.isConnected && document.activeElement === document.body) (pressed.disabled ? save : pressed).focus()
  }
  async function backUp(event) {
    const pressed = event.currentTarget, shown = notice, had = document.activeElement === pressed
    pressed.disabled = true
    try {
      const records = await backup(session.store)
      if (disposed || notice !== shown) return
      backedUp = records
      const holds = holdsBoard()
      if (!holds) backedUp = null
      reload.disabled = !holds
      message.textContent = holds ? BACKED_UP : CHANGED_DURING_BACKUP
    } catch (error) {
      if (!disposed && notice === shown) message.textContent = `备份失败，当前修改仍保留在画布中：${error.message}`
    } finally {
      pressed.disabled = false
      keepFocus(pressed, had)
    }
  }
  async function loadLatest(event) {
    const pressed = event.currentTarget, shown = notice, had = document.activeElement === pressed
    reload.disabled = true
    if (!holdsBoard()) { backUpAgain(); keepFocus(pressed, had); return }
    try {
      // Read first: the work stays on screen until the latest board is in hand.
      await session.refresh()
      if (disposed || notice !== shown) return
      if (!holdsBoard()) { backUpAgain(); return }
      // A stroke under way or being saved would land after the backup: the history stays until it is done.
      if (busy()) throw new Error('请先结束当前操作，再加载最新画布。')
      await forgetHistory()
      if (disposed || notice !== shown) return
      // Work saved into it while the history went is not in the backup.
      if (!holdsBoard()) { backUpAgain(); return }
      session.discardPending()
    } catch (error) {
      if (disposed || notice !== shown) return
      message.textContent = `加载失败，当前修改仍保留在画布中：${error.message}`
      reload.disabled = !holdsBoard()
    } finally { if (!disposed && notice === shown) keepFocus(pressed, had) }
  }
  function show(pending) {
    notice = document.createElement('div')
    notice.className = 'hicanvas-conflict-notice'
    notice.setAttribute('role', 'alert')
    message = document.createElement('span')
    message.textContent = asked = askFor(pending)
    save = button('备份当前修改')
    reload = button('加载最新画布')
    reload.disabled = true
    save.addEventListener('click', backUp)
    reload.addEventListener('click', loadLatest)
    notice.append(message, save, reload)
    notices.prepend(notice)
  }
  function hide() {
    notice?.remove()
    notice = asked = message = save = reload = backedUp = null
  }
  const stopWatching = react('new editor conflict backup', () => {
    const pending = stuckOf(session.state.get())
    if (pending && !notice) show(pending)
    else if (!pending && notice) hide()
    // Stuck for another reason now (refused, then in conflict): say so.
    else if (pending && askFor(pending) !== asked) message.textContent = asked = askFor(pending)
  })
  // Edits made after the backup are not in it. The first one ends it, so a large board is
  // compared once, not on every change (the old app counts changes).
  const stopListening = session.store.listen(() => { if (backedUp && !holdsBoard()) backUpAgain() }, { scope: 'document' })
  return () => {
    disposed = true
    stopWatching()
    stopListening()
    hide()
  }
}
