import { lazy, Suspense, useEffect, useState } from 'react'
import { openingOptions } from '../new-editor/opening.js'
import { initializeConversation } from './client.js'
import { BoardHome } from './BoardHome.jsx'
import { appWords, describe } from '../app-language.js'
import { AppLanguage } from '../app-language-react.js'
import { openingLanguage, tellDesktop } from '../new-editor/language.js'
import { markTheme } from '../new-editor/window-theme.js'
import { askServiceIn } from '../service-language.js'

// The board opens in hiCanvas's own editor (#587). What the address asks of this opening is read before
// the board's address replaces the page's, which drops `?ui=` and `?lang=`; the studio interface alone is
// kept for what this window opens next (opening.js).
const NewEditor = lazy(() => import('../new-editor/NewEditor.jsx'))
const windowStorage = () => { try { return window.sessionStorage } catch { return null } }
const openWith = openingOptions({ search: window.location.search, storage: windowStorage() })
// In the 界面语言 the editor will open in (#540): what is shown before a board is, and the home page when
// there is none (#541). The local service answers it in that language too (#544): why it turns a request
// down, the first board's name.
const language = openingLanguage(window, openWith.previewLanguage)
// The app's windows are dark on a dark board (#782), from the first screen on.
markTheme(window)
askServiceIn(language)
const words = appWords(language)
const opening = <main className="cowart-status" role="status">{words.editor.openingBoard}</main>

export function ConversationApp() {
  const [ready, setReady] = useState(false)
  const [error, setError] = useState(null)
  const [empty, setEmpty] = useState(false)
  const [message, setMessage] = useState('')
  // The desktop shell's words follow the page's (#546); the editor tells it again as its language changes.
  useEffect(() => tellDesktop(() => language, window), [])
  useEffect(() => {
    let active = true
    function deleted() {
      document.title = 'hiCanvas'
      history.replaceState(null, '', '/')
      try { localStorage.removeItem('hicanvas:last-conversation') } catch { /* 本机偏好可禁用。 */ }
      setMessage(words.home.deleted)
      setEmpty(true)
    }
    window.addEventListener('hicanvas:board-deleted', deleted)
    initializeConversation().then(board => { if (active) { setEmpty(!board); setReady(true) } }).catch(e => {
      if (!active) return
      if (e.status !== 410 && e.status !== 404) return setError(e)
      deleted()
      setReady(true)
    })
    return () => { active = false; window.removeEventListener('hicanvas:board-deleted', deleted) }
  }, [])
  if (error) {
    return <main className="cowart-status" role="alert">
      {describe(error, language)}<button onClick={() => location.reload()} type="button">{words.home.retry}</button>
    </main>
  }
  if (!ready) return opening
  if (empty) return <AppLanguage language={language}><BoardHome message={message} /></AppLanguage>
  return <Suspense fallback={opening}><NewEditor {...openWith} /></Suspense>
}
