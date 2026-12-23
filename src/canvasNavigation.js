import { appError } from './app-language.js'

const navigation = new WeakMap()

// The desktop app calls window.hiCanvasPrepareNavigation before it switches boards or closes
// the window, and keeps the window as it is when that rejects. `leave`, when given, is what it calls
// once the person has said they are going, whatever was asked (window.hiCanvasLeave). Returns the way
// to take them back, which leaves them alone once someone else has offered theirs.
export function offerNavigationGuard(view, flush, leave) {
  if (view) Object.assign(view, { hiCanvasPrepareNavigation: flush, hiCanvasLeave: leave })
  return () => {
    if (view?.hiCanvasPrepareNavigation !== flush) return
    delete view.hiCanvasPrepareNavigation
    delete view.hiCanvasLeave
  }
}

export function attachCanvasNavigation(editor, { save, didSave }) {
  const flush = async () => {
    const before = editor.store.getStoreSnapshot()
    const result = await save()
    if (result?.ok === false) throw result.message ? new Error(result.message) : appError('notSaved')
    const saved = result?.snapshot?.store || before.store
    const current = editor.store.getStoreSnapshot().store
    const changed = Object.keys(current).length !== Object.keys(saved).length
      || Object.entries(current).some(([id, record]) => JSON.stringify(record) !== JSON.stringify(saved[id]))
    // Leaving is refused while the board changed during the last save.
    if (changed) throw appError('changedWhileSaving')
    didSave()
  }
  navigation.set(editor, flush)
  const withdraw = offerNavigationGuard(editor.getContainer?.()?.ownerDocument?.defaultView, flush)
  return () => {
    if (navigation.get(editor) === flush) navigation.delete(editor)
    withdraw()
  }
}

export async function prepareCanvasNavigation(editor) {
  const flush = navigation.get(editor)
  if (!flush) throw appError('notReady')
  await flush()
}
