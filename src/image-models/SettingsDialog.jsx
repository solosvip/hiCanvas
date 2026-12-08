import { createPortal } from 'react-dom'
import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { useModels, ModelPicker } from './ModelContext.jsx'
import { AIConnection } from '../ai-connection/AIConnection.jsx'
import { ModelForm } from './ModelForm.jsx'
import { openingPlace, placeInside } from './dialogPlace.js'
import { useAppWords, useDescribe } from '../app-language-react.js'

// The settings dialog (生图模型 and AI 接入), open while the models' context says so: whatever button
// opens it, the old editor's in its menu row or the new one's (#446).
export function SettingsDialog() {
  const { models, loading, error: loadError, reload, update, open, setOpen } = useModels()
  const say = useDescribe()
  const words = useAppWords().settings
  const panelRef = useRef(null)
  const dragState = useRef(null)
  const [tab, setTab] = useState('models')
  const [editing, setEditing] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [position, setPosition] = useState(null)

  useEffect(() => {
    if (open) {
      setPosition(openingPlace(windowSize()))
    } else {
      setEditing(null)
      setError(null)
    }
  }, [open])

  // Kept inside the window whenever the dialog grows (a form, a line of error) or the window shrinks (#576).
  const placed = position !== null
  useEffect(() => {
    const panel = panelRef.current
    if (!open || !placed || !panel) return
    const fit = () => setPosition(current => current && placeInside(current, panelSize(panel), windowSize()))
    const watch = new ResizeObserver(fit)
    watch.observe(panel)
    window.addEventListener('resize', fit)
    return () => { watch.disconnect(); window.removeEventListener('resize', fit) }
  }, [open, placed])

  function beginDrag(event) {
    if (event.button !== 0 || !position) return
    dragState.current = { startX: event.clientX, startY: event.clientY, originX: position.x, originY: position.y }
    function move(pointerEvent) {
      const current = dragState.current
      if (!current) return
      const to = { x: current.originX + pointerEvent.clientX - current.startX, y: current.originY + pointerEvent.clientY - current.startY }
      setPosition(placeInside(to, panelSize(panelRef.current), windowSize()))
    }
    function end() {
      dragState.current = null
      document.removeEventListener('pointermove', move)
      document.removeEventListener('pointerup', end)
    }
    document.addEventListener('pointermove', move)
    document.addEventListener('pointerup', end)
    event.preventDefault()
  }

  async function remove(model) {
    if (!window.confirm(words.confirmRemove(model.name))) return
    setBusy(true)
    try {
      await update(`/api/image-models/${model.id}`, 'DELETE')
      setError(null)
    } catch (removeError) {
      setError(removeError)
    } finally {
      setBusy(false)
    }
  }

  const content = open && position ? (
    <div className="hc-settings-layer" onClick={event => { if (event.target === event.currentTarget && !busy) setOpen(false) }}
      onPointerDown={event => event.stopPropagation()}>
      <section ref={panelRef} className="hc-model-dialog" aria-labelledby="hc-model-title" aria-modal="true" role="dialog"
        style={{ left: `${position.x}px`, top: `${position.y}px` }}>
        <div className="hc-model-heading" onPointerDown={beginDrag}>
          <div><span className="hc-model-eyebrow">{words.eyebrow}</span><h2 id="hc-model-title">{words.title}</h2></div>
          <button aria-label={words.close} className="hc-model-close" disabled={busy} onClick={() => setOpen(false)} type="button">
            <X aria-hidden="true" size={16} strokeWidth={2} />
          </button>
        </div>
        <div className="hc-settings-tabs" role="tablist" aria-label={words.tabs} onKeyDown={event => {
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
          event.preventDefault()
          const next = event.key === 'Home' ? 'models' : event.key === 'End' ? 'ai' : tab === 'ai' ? 'models' : 'ai'
          setTab(next)
          event.currentTarget.querySelector(next === 'ai' ? '#hc-tab-ai' : '#hc-tab-models').focus()
        }}>
          <button id="hc-tab-models" type="button" role="tab" aria-selected={tab === 'models'} tabIndex={tab === 'models' ? 0 : -1}
            aria-controls="hc-settings-content" onClick={() => setTab('models')}>{words.models}</button>
          <button id="hc-tab-ai" type="button" role="tab" aria-selected={tab === 'ai'} tabIndex={tab === 'ai' ? 0 : -1}
            aria-controls="hc-settings-content" onClick={() => setTab('ai')}>{words.ai}</button>
        </div>
        <div id="hc-settings-content" role="tabpanel" aria-labelledby={tab === 'ai' ? 'hc-tab-ai' : 'hc-tab-models'}>
        {tab === 'ai' ? <AIConnection /> : <>
        <p className="hc-model-help" id="hc-model-help">{words.help}</p>
        {loading ? <p role="status">{words.loading}</p> : loadError
          ? <div role="alert"><p>{say(loadError)}</p><button onClick={reload} type="button">{words.reload}</button></div> : editing ?
          <ModelForm key={editing.id || 'new'} model={editing.id ? editing : null} onSaved={() => setEditing(null)} onCancel={() => setEditing(null)} /> : <>
            <div className="hc-model-section-heading">
              <div><span className="hc-model-eyebrow">IMAGE</span><h3>{words.models}</h3></div>
              <span className="hc-model-count">{words.count(models.length)}</span>
            </div>
            <ModelPicker disabled={busy} />
            {!models.length && <p>{words.none}</p>}
            <ul className="hc-model-list">{models.map(model => <li key={model.id}>
              <div className="hc-model-info"><strong>{model.name}</strong><span>{model.model}</span><small>{model.baseUrl}</small></div>
              <div className="hc-model-actions">
                <button disabled={busy} aria-label={words.editModel(model.name)} onClick={() => setEditing(model)} type="button">{words.edit}</button>
                <button disabled={busy} aria-label={words.removeModel(model.name)} onClick={() => remove(model)} type="button">{words.remove}</button>
              </div>
            </li>)}</ul>
            <button className="hc-primary hc-add-model" disabled={busy} onClick={() => setEditing({})} type="button">
              <span>{words.addMark}</span>{words.add}
            </button>
          </>}
        {error && <p className="hc-model-error" role="alert">{say(error)}</p>}
        </>}
        </div>
      </section>
    </div>
  ) : null

  return typeof document !== 'undefined' ? createPortal(content, document.body) : null
}

const windowSize = () => ({ width: window.innerWidth, height: window.innerHeight })
const panelSize = panel => ({ width: panel?.offsetWidth || 624, height: panel?.offsetHeight || 560 })
