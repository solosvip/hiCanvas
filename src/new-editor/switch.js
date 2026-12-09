import { languages } from './language.js'

// Which editor opens boards (#395, #584), kept on this computer under one name: 'new' or 'old'.
// The desktop app (its shell hands the page `hiCanvasDesktop`) opens them in the new editor unless the old
// one was chosen there: the trial (#582). Elsewhere (a browser, the plain windows the measuring tools
// open as the old app) the old one opens unless the new was chosen. `?editor=new` or `?editor=old`
// chooses, and is remembered.
export const editorKey = 'hicanvas:editor'
const chosen = (kept, desktop) => kept === 'new' || (kept !== 'old' && desktop)

export function wantsNewEditor({ search = '', storage = null, desktop = false } = {}) {
  const asked = new URLSearchParams(search).get('editor')
  const choice = asked === 'new' || asked === 'old' ? asked : null
  try {
    if (choice) storage?.setItem(editorKey, choice)
    return chosen(storage ? storage.getItem(editorKey) : choice, desktop)
  } catch { return chosen(choice, desktop) }
}

// What the address asks of this opening only, read before the page takes the board's address
// (ConversationApp): `?ui=minimal` the minimal interface in place of the default one (#444),
// `?lang=en` (or zh-cn) the interface in that language before it is released (#537).
export function openingOptions({ search = '' } = {}) {
  const asked = new URLSearchParams(search), language = asked.get('lang')
  return Object.freeze({ minimalUi: asked.get('ui') === 'minimal', previewLanguage: languages.includes(language) ? language : null })
}

// Opens this window again in the other editor (#584): first the board is saved, as before another
// board opens (window.hiCanvasPrepareNavigation, which both editors offer); when it cannot be, this
// rejects and nothing changes. Then the choice is kept and the page loads again. The other windows
// hear it (followEditorSwitch).
export async function switchEditor(to, { view, storage }) {
  if (to !== 'new' && to !== 'old') throw new Error(`No such editor: ${to}`)
  if (typeof view.hiCanvasPrepareNavigation === 'function') await view.hiCanvasPrepareNavigation()
  storage.setItem(editorKey, to)
  view.location.reload()
}

// Every other window of this app follows a switch made in one (#584), so that a board is not written
// by both editors at once: each saves its board first, trying again every `retryMs` while it cannot
// (its save notice says why), and loads again once it has. `current` is the editor it shows.
export function followEditorSwitch({ view, storage, current, desktop = false, retryMs = 1000 }) {
  let timer = null, stopped = false
  const wanted = () => {
    try { return chosen(storage.getItem(editorKey), desktop) ? 'new' : 'old' } catch { return current }
  }
  async function follow() {
    timer = null
    if (stopped || wanted() === current) return
    try {
      if (typeof view.hiCanvasPrepareNavigation === 'function') await view.hiCanvasPrepareNavigation()
    } catch {
      if (!stopped) timer = view.setTimeout(follow, retryMs)
      return
    }
    if (!stopped && wanted() !== current) view.location.reload()
  }
  const heard = event => {
    if ((event.key === editorKey || event.key === null) && !timer) follow()
  }
  view.addEventListener('storage', heard)
  return () => { stopped = true; view.clearTimeout(timer); view.removeEventListener('storage', heard) }
}

// For the desktop app's menu (#584): the shell is told which editor this window shows, and may call
// window.hiCanvasSwitchEditor() to open it in the other. Returns how to take that back.
export function offerEditorSwitch({ view, storage, current }) {
  const other = current === 'new' ? 'old' : 'new'
  const offered = () => switchEditor(other, { view, storage })
  view.hiCanvasSwitchEditor = offered
  try { Promise.resolve(view.hiCanvasDesktop?.setEditor?.(current)).catch(() => {}) } catch { /* 旧外壳没有这一项。 */ }
  return () => { if (view.hiCanvasSwitchEditor === offered) delete view.hiCanvasSwitchEditor }
}
