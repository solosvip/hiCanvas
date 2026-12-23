import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { imageApi } from '../image-models/client.js'
import { useAppWords, useDescribe } from '../app-language-react.js'

// The board's generated pictures, open while `open`: each can be put on the board (`insert(image)`, which
// the editor showing the board does; the dialog closes once it is in) or downloaded. Whatever button
// opens it, the old editor's in its menu row or the new one's (#446). `onClose` hears it go.
export function ImageResultsDialog({ open, onClose, insert }) {
  const say = useDescribe()
  const words = useAppWords().results
  const dialog = useRef(null)
  const [images, setImages] = useState([])
  // Loading from the first frame of an opening until its answer is in, so that it never says there are none
  // before it has looked (#795).
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    // Closed, it goes back to where an opening starts, the last one's trouble with it.
    if (!open) { dialog.current?.close(); setLoading(true); setError(null); return }
    dialog.current?.showModal()
    let active = true
    imageApi('/api/images/results')
      .then(data => { if (active) setImages(data.images) })
      .catch(e => { if (active) setError(e) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [open])
  async function put(image) {
    setBusy(true)
    setError(null)
    try {
      await insert(image)
      onClose()
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }
  const cancel = event => { if (busy) event.preventDefault(); else onClose() }
  return createPortal(<dialog className="hc-conversation-dialog hc-model-dialog" ref={dialog} aria-labelledby="hc-image-results-title" onCancel={cancel}
    onClose={onClose}>
      <div className="hc-model-heading">
        <div><span className="hc-model-eyebrow">{words.eyebrow}</span><h2 id="hc-image-results-title">{words.title}</h2></div>
        <button type="button" className="hc-model-close" aria-label={words.close} disabled={busy} onClick={onClose}>
          <X className="hc-settings-icon" aria-hidden="true" />
        </button>
      </div>
      <p>{words.hint}</p>
      {loading ? <p role="status">{words.loading}</p> : !error && !images.length ? <p>{words.none}</p> : null}
      {error && <p role="alert" className="hc-model-error">{say(error)}</p>}
      <div className="hc-image-results">{images.map(image => <article key={image.src}>
        <img src={image.src} alt={words.alt} loading="lazy" />
        <div className="hc-model-actions">
          <button type="button" disabled={busy} onClick={() => put(image)}>{words.put}</button><a download href={image.src}>{words.download}</a>
        </div>
      </article>)}</div>
    </dialog>, document.body)
}
