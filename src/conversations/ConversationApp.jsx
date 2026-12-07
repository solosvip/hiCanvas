import { lazy, Suspense, useEffect, useState } from 'react'
import App from '../editor/App.jsx'
import { openingOptions, wantsNewEditor } from '../new-editor/switch.js'
import { initializeConversation } from './client.js'
import { BoardHome } from './BoardHome.jsx'
import { appWords } from '../app-language.js'
import { openingLanguage } from '../new-editor/language.js'

// The new editor only in development builds (#395); production builds drop it entirely.
// Asked before the board's address replaces the page's, which drops `?editor=` (and `?ui=`, `?lang=`).
const NewEditor = import.meta.env.DEV ? lazy(() => import('../new-editor/NewEditor.jsx')) : null
const local = () => { try { return window.localStorage } catch { return null } }
const newEditorOn = import.meta.env.DEV && wantsNewEditor({ search: window.location.search, storage: local() })
const openWith = newEditorOn ? openingOptions({ search: window.location.search }) : null
// In the 界面语言 the new editor will open in (#540); the old one is in 简体中文.
const openingWords = appWords(newEditorOn ? openingLanguage(window, openWith.previewLanguage) : 'zh-cn').editor.openingBoard
const opening = <main className="cowart-status" role="status">{openingWords}</main>

export function ConversationApp() {
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const [empty, setEmpty] = useState(false)
  const [message, setMessage] = useState('')
  useEffect(() => {
    let active = true
    function deleted() {
      document.title = 'hiCanvas'
      history.replaceState(null, '', '/')
      try { localStorage.removeItem('hicanvas:last-conversation') } catch { /* 本机偏好可禁用。 */ }
      setMessage('画板已删除'); setEmpty(true)
    }
    window.addEventListener('hicanvas:board-deleted', deleted)
    initializeConversation().then(board => { if (active) { setEmpty(!board); setReady(true) } }).catch(e => {
      if (!active) return
      if (e.status === 410 || e.status === 404) { deleted(); setReady(true) } else setError(e.message)
    })
    return () => { active = false; window.removeEventListener('hicanvas:board-deleted', deleted) }
  }, [])
  if (error) return <main className="cowart-status" role="alert">{error}<button onClick={() => location.reload()} type="button">重试</button></main>
  if (!ready) return opening
  if (empty) return <BoardHome message={message} />
  return newEditorOn ? <Suspense fallback={opening}><NewEditor {...openWith} /></Suspense> : <App />
}
