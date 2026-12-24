import { useEffect, useRef, useState } from 'react'
import { currentConversationId } from '../conversations/client.js'
import { createCanvasChannel } from './channel.js'
import { mountNewEditor } from './mount.js'
import { editorActor } from './actor.js'
import { openingLanguage } from './language.js'
import { appWords, describe } from '../app-language.js'
import '../../ui/kit/kit.css'
import '../../ui/ui.css'
import '../../ui/minimal/minimal.css'
import './new-editor.css'

const tabStorage = () => { try { return window.sessionStorage } catch { return null } }

// The open board in the new editor (#395), behind the development switch. Only this
// writes the board while it is shown: the old editor and its whole-board saves are not
// mounted at all. Opening, failing to open and failing to save look as they do in the old
// app (.cowart-status, .hicanvas-save-feedback); notices that stay up stack in one column.
// `minimalUi`: the minimal interface over the board in place of the default one (#444);
// `studioUi`: the studio one (#946), in the development build only, its code and styles read only then; `previewLanguage`: the
// interface in that language before it is released (#537). Its own words are in the 界面语言: the
// one it starts in while the board opens, then the editor's (#540).
export default function NewEditor({ minimalUi = false, studioUi = false, previewLanguage = null }) {
  const area = useRef(null), host = useRef(null), notices = useRef(null), toasts = useRef(null)
  const [status, setStatus] = useState({ opening: true })
  const [attempt, setAttempt] = useState(0)
  const [language, setLanguage] = useState(() => openingLanguage(window, previewLanguage))
  const words = appWords(language).editor
  useEffect(() => {
    const abandoned = new AbortController()
    let dispose = null
    const boardId = currentConversationId()
    setStatus({ opening: true })
    // The places are taken now: by the time the studio's code has come, the editor may be gone.
    const place = host.current, around = { notices: notices.current, toasts: toasts.current, dropArea: area.current }
    const mount = async () => mountNewEditor(place, {
      channel: createCanvasChannel(), actor: editorActor(boardId, tabStorage()), boardId, signal: abandoned.signal,
      ...around, minimalUi, mountStudio: import.meta.env.DEV && studioUi ? (await import('./studio.js')).mountStudioUi : null, previewLanguage,
      onStatus: next => { if (!abandoned.signal.aborted) setStatus(next) },
      onLanguage: next => { if (!abandoned.signal.aborted) setLanguage(next) },
    })
    mount().then(release => {
      if (abandoned.signal.aborted) return release()
      dispose = release
      setStatus(current => current.opening ? {} : current)
    }, error => { if (!abandoned.signal.aborted) setStatus({ failed: error }) })
    // The editor draws with its own React root, which it takes down at once. Done while this app
    // is still taking the editor away (the board deleted, #399), React warns of a race; so the
    // editor is let go of just after.
    return () => {
      abandoned.abort()
      if (dispose) queueMicrotask(dispose)
    }
  }, [attempt, minimalUi, studioUi, previewLanguage])
  return (
    <main className="hicanvas-new-editor" aria-label={words.name} ref={area}>
      <div className="hicanvas-new-editor-host" ref={host} />
      {status.opening && <p className="cowart-status hicanvas-new-editor-cover" aria-live="polite">{words.opening}</p>}
      {status.failed && (
        <p className="cowart-status hicanvas-new-editor-cover" role="alert">
          {words.failed(describe(status.failed, language))}
          <button type="button" onClick={() => setAttempt(value => value + 1)}>{words.retry}</button>
        </p>
      )}
      <div className="hicanvas-new-editor-alerts">
        <div className="hicanvas-new-editor-alert-slot" ref={notices} />
        {status.error && <p className="hicanvas-save-feedback" role="alert">{words.error(describe(status.error, language))}</p>}
      </div>
      {status.notice && <p className="hicanvas-new-editor-notice" role="status">{describe(status.notice, language)}</p>}
      <ol className="hicanvas-new-editor-toasts" ref={toasts} aria-label={words.toasts} />
    </main>
  )
}
