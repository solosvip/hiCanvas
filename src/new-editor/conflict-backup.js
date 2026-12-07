import { react } from '@tldraw/state'
import { isEqual } from '@tldraw/utils'
import { backupCanvas } from '../backupCanvas.js'
import { appError, appWords, describe } from '../app-language.js'
import { followLanguage } from './language.js'

// Work the service will not take as it is (a version conflict, or a refusal): back it up first,
// then load the latest board (#398). The old app's notice, words and order (src/editor/App.jsx,
// showSaveConflict; seen beside this one in tools/renderer-preview/host-check.mjs): 「加载最新画布」
// only once a backup holds exactly what the board shows, edits after it ask for a new one, and
// a load that fails keeps the work on screen. Loading forgets this window's undo history, as
// the old app clears its own: undoing a change the conflict touched would only fail. Seen in the
// old app (2026-12-04): the backup is hicanvas-unsaved-<time>.json holding what the window shows,
// and after loading ⌘Z changes nothing; it then keeps its 「尚未保存」 notice and moves the view
// back to the origin, which this one does not (feature list, H14).
const stuckOf = state => ['conflict', 'rejected'].includes(state.pending?.reason) ? state.pending : null
// What the notice says first, as how to say it in a language (app-language.js). The old app has no
// refusal of this kind: it sends the whole board. The service's reason, then the same request.
const askFor = pending => pending.reason === 'conflict' ? words => words.conflict.changed
  : (words, language) => words.conflict.refused(describe(pending.error, language))
// Which of those it is: said again only when that changes (a conflict always says the same).
const askedOf = pending => pending.reason === 'conflict' ? 'conflict' : `rejected ${pending.error?.message ?? ''}`

// `session` is the editor runtime, the notice goes first into `notices`, `forgetHistory()`
// clears this window's undo history on the service, `backup(store)` saves the records and
// resolves to them, and `language()` is the 界面语言, followed as it changes. Returns the
// function that takes the notice down for good.
export function offerConflictBackup({ notices, session, forgetHistory, backup = backupCanvas, language = () => 'zh-cn' }) {
  const document = notices.ownerDocument
  let notice = null, asked = null, saying = null, message = null, save = null, reload = null, backedUp = null, disposed = false
  const button = () => {
    const element = document.createElement('button')
    element.type = 'button'
    return element
  }
  // The notice's words in the language now; `next`, how to say its line, replaces the one it says.
  const tell = (next = saying) => {
    const words = appWords(language())
    saying = next
    message.textContent = saying(words, language())
    save.textContent = words.conflict.backUp
    reload.textContent = words.conflict.load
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
    tell(words => words.conflict.backUpAgain)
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
      tell(holds ? words => words.conflict.backedUp : words => words.conflict.changedDuringBackup)
    } catch (error) {
      if (!disposed && notice === shown) tell((words, language) => words.conflict.backupFailed(describe(error, language)))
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
      if (busy()) throw appError('finishFirst')
      await forgetHistory()
      if (disposed || notice !== shown) return
      // Work saved into it while the history went is not in the backup.
      if (!holdsBoard()) { backUpAgain(); return }
      session.discardPending()
    } catch (error) {
      if (disposed || notice !== shown) return
      tell((words, language) => words.conflict.loadFailed(describe(error, language)))
      reload.disabled = !holdsBoard()
    } finally { if (!disposed && notice === shown) keepFocus(pressed, had) }
  }
  function show(pending) {
    notice = document.createElement('div')
    notice.className = 'hicanvas-conflict-notice'
    notice.setAttribute('role', 'alert')
    message = document.createElement('span')
    save = button()
    reload = button()
    asked = askedOf(pending)
    tell(askFor(pending))
    reload.disabled = true
    save.addEventListener('click', backUp)
    reload.addEventListener('click', loadLatest)
    notice.append(message, save, reload)
    notices.prepend(notice)
  }
  function hide() {
    notice?.remove()
    notice = asked = saying = message = save = reload = backedUp = null
  }
  const stopWatching = react('new editor conflict backup', () => {
    const pending = stuckOf(session.state.get())
    if (pending && !notice) show(pending)
    else if (!pending && notice) hide()
    // Stuck for another reason now (refused, then in conflict): say so.
    else if (pending && askedOf(pending) !== asked) { asked = askedOf(pending); tell(askFor(pending)) }
  })
  const stopRelabelling = followLanguage('new editor conflict backup language', language, () => { if (notice) tell() })
  // Edits made after the backup are not in it. The first one ends it, so a large board is
  // compared once, not on every change (the old app counts changes).
  const stopListening = session.store.listen(() => { if (backedUp && !holdsBoard()) backUpAgain() }, { scope: 'document' })
  return () => {
    disposed = true
    stopWatching()
    stopRelabelling()
    stopListening()
    hide()
  }
}
