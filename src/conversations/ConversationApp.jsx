import { lazy, Suspense, useEffect, useState } from 'react'
import App from '../editor/App.jsx'
import { openingOptions, wantsNewEditor } from '../new-editor/switch.js'
import { initializeConversation } from './client.js'
import { BoardHome } from './BoardHome.jsx'
import { appWords, describe } from '../app-language.js'
import { AppLanguage } from '../app-language-react.js'
import { openingLanguage, tellDesktop } from '../new-editor/language.js'
import { askServiceIn } from '../service-language.js'

// The new editor only in development builds (#395); production builds drop it entirely.
// Asked before the board's address replaces the page's, which drops `?editor=` (and `?ui=`, `?lang=`).
const NewEditor = import.meta.env.DEV ? lazy(() => import('../new-editor/NewEditor.jsx')) : null
const local = () => { try { return window.localStorage } catch { return null } }
const newEditorOn = import.meta.env.DEV && wantsNewEditor({ search: window.location.search, storage: local() })
const openWith = newEditorOn ? openingOptions({ search: window.location.search }) : null
// In the 界面语言 the new editor will open in (#540): what is shown before a board is, and the home
// page when there is none (#541); the old one is in 简体中文.
const language = newEditorOn ? openingLanguage(window, openWith.previewLanguage) : 'zh-cn'
// The local service answers it in that language too (#544): why it turns a request down, the first board's name.
if (newEditorOn) askServiceIn(language)
const words = appWords(language)
const opening = <main className="cowart-status" role="status">{words.editor.openingBoard}</main>

export function ConversationApp() {
  const [ready, setReady] = useState(false)
  const [error, setError] = useState(null)
  const [empty, setEmpty] = useState(false)
  const [message, setMessage] = useState('')
  // The desktop shell's words follow the page's (#546): the old editor's are always 简体中文; the new
  // editor tells it again as its language changes.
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
  return newEditorOn ? <Suspense fallback={opening}><NewEditor {...openWith} /></Suspense> : <App />
}
