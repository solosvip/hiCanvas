import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { imageApi } from '../image-models/client.js'

// The board's generated pictures, open while `open`: each can be put on the board (`insert(image)`, which
// the editor showing the board does; the dialog closes once it is in) or downloaded. Whatever button
// opens it, the old editor's in its menu row or the new one's (#446). `onClose` hears it go.
export function ImageResultsDialog({ open, onClose, insert }) {
  const dialog = useRef(null)
  const [images, setImages] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!open) { dialog.current?.close(); return }
    dialog.current?.showModal()
    let active = true
    setLoading(true); setError('')
    imageApi('/api/images/results').then(data => { if (active) setImages(data.images) }).catch(e => { if (active) setError(e.message) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [open])
  async function put(image) {
    setBusy(true); setError('')
    try { await insert(image); onClose() }
    catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  const cancel = event => { if (busy) event.preventDefault(); else onClose() }
  return createPortal(<dialog className="hc-conversation-dialog hc-model-dialog" ref={dialog} aria-labelledby="hc-image-results-title" onCancel={cancel}
    onClose={onClose}>
      <div className="hc-model-heading">
        <div><span className="hc-model-eyebrow">当前画板</span><h2 id="hc-image-results-title">图片结果</h2></div>
        <button type="button" className="hc-model-close" aria-label="关闭图片结果" disabled={busy} onClick={onClose}>
          <X className="hc-settings-icon" aria-hidden="true" />
        </button>
      </div>
      <p>生成的图片会保存在这里，插入失败也可以找回。</p>
      {loading ? <p role="status">正在读取图片…</p> : !error && !images.length ? <p>还没有生成图片。</p> : null}
      {error && <p role="alert" className="hc-model-error">{error}</p>}
      <div className="hc-image-results">{images.map(image => <article key={image.src}>
        <img src={image.src} alt="生成的图片" loading="lazy" />
        <div className="hc-model-actions">
          <button type="button" disabled={busy} onClick={() => put(image)}>放入画板</button><a download href={image.src}>下载</a>
        </div>
      </article>)}</div>
    </dialog>, document.body)
}
