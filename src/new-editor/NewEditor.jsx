import { useEffect, useRef, useState } from 'react'
import { currentConversationId } from '../conversations/client.js'
import { createCanvasChannel } from './channel.js'
import { mountNewEditor } from './mount.js'
import { editorActor } from './actor.js'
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
// `previewLanguage`: the interface in that language before it is released (#537).
export default function NewEditor({ minimalUi = false, previewLanguage = null }) {
  const area = useRef(null), host = useRef(null), notices = useRef(null), toasts = useRef(null)
  const [status, setStatus] = useState({ opening: true })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const abandoned = new AbortController()
    let dispose = null
    const boardId = currentConversationId()
    setStatus({ opening: true })
    mountNewEditor(host.current, {
      channel: createCanvasChannel(), actor: editorActor(boardId, tabStorage()), boardId, signal: abandoned.signal,
      notices: notices.current, toasts: toasts.current, dropArea: area.current, minimalUi, previewLanguage,
      onStatus: next => { if (!abandoned.signal.aborted) setStatus(next) },
    }).then(release => {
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
  }, [attempt, minimalUi, previewLanguage])
  return (
    <main className="hicanvas-new-editor" aria-label="hiCanvas 无限画布" ref={area}>
      <div className="hicanvas-new-editor-host" ref={host} />
      {status.opening && <p className="cowart-status hicanvas-new-editor-cover" aria-live="polite">正在加载画布…</p>}
      {status.failed && (
        <p className="cowart-status hicanvas-new-editor-cover" role="alert">
          画板打不开：{status.failed.message}
          <button type="button" onClick={() => setAttempt(value => value + 1)}>重试</button>
        </p>
      )}
      <div className="hicanvas-new-editor-alerts">
        <div className="hicanvas-new-editor-alert-slot" ref={notices} />
        {status.error && <p className="hicanvas-save-feedback" role="alert">操作失败：{status.error.message}</p>}
      </div>
      {status.notice && <p className="hicanvas-new-editor-notice" role="status">{status.notice.message}</p>}
      <ol className="hicanvas-new-editor-toasts" ref={toasts} aria-label="通知" />
    </main>
  )
}
