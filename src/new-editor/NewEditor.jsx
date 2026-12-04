import { useEffect, useRef, useState } from 'react'
import { currentConversationId } from '../conversations/client.js'
import { createCanvasChannel } from './channel.js'
import { mountNewEditor } from './mount.js'
import { editorActor } from './actor.js'
import './new-editor.css'

const session = () => { try { return window.sessionStorage } catch { return null } }

// The open board in the new editor (#395), behind the development switch. Only this
// writes the board while it is shown: the old editor and its whole-board saves are not
// mounted at all.
export default function NewEditor() {
  const host = useRef(null)
  const [status, setStatus] = useState({ opening: true })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true, dispose = null
    const boardId = currentConversationId()
    setStatus({ opening: true })
    mountNewEditor(host.current, {
      channel: createCanvasChannel(), actor: editorActor(boardId, session()), boardId,
      onStatus: next => { if (active) setStatus(next) },
    }).then(release => {
      if (!active) return release()
      dispose = release
      setStatus(current => current.opening ? {} : current)
    }, error => { if (active) setStatus({ failed: error }) })
    return () => { active = false; dispose?.() }
  }, [attempt])
  const message = status.opening ? '正在打开画板…' : status.failed ? `画板打不开：${status.failed.message}`
    : status.error ? `操作失败：${status.error.message}` : status.notice?.message
  return (
    <main className="hicanvas-new-editor">
      <div className="hicanvas-new-editor-host" ref={host} />
      {message && (
        <output className="hicanvas-new-editor-status" role={status.failed || status.error ? 'alert' : 'status'}>
          {message}
          {status.failed && <button type="button" onClick={() => setAttempt(value => value + 1)}>重试</button>}
        </output>
      )}
    </main>
  )
}
