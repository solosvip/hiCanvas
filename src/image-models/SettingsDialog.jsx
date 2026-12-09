import { createPortal } from 'react-dom'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Image, Plug, Plus, X } from 'lucide-react'
import { useModels, ModelPicker } from './ModelContext.jsx'
import { AIConnection } from '../ai-connection/AIConnection.jsx'
import { ModelForm } from './ModelForm.jsx'
import { openingPlace, placeInside } from './dialogPlace.js'
import { useAppWords, useDescribe } from '../app-language-react.js'

// The sections down the left of 设置 (#607), in order: more settings are added below these.
const sections = [{ key: 'models', tab: 'hc-tab-models', Icon: Image }, { key: 'ai', tab: 'hc-tab-ai', Icon: Plug }]

// The settings dialog (生图模型 and AI 接入), open while the models' context says so: whatever button
// opens it, the old editor's in its menu row or the new one's (#446). Its size is fixed (settings.css):
// a section chosen or a form opened scrolls inside it and never makes it grow (#607).
export function SettingsDialog() {
  const { models, activeModelId, loading, error: loadError, reload, update, open, setOpen } = useModels()
  const say = useDescribe()
  const allWords = useAppWords(), words = allWords.settings
  const panelRef = useRef(null)
  const dragState = useRef(null)
  const [tab, setTab] = useState('models')
  const [editing, setEditing] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [position, setPosition] = useState(null)

  useEffect(() => {
    if (open) return
    setEditing(null)
    setError(null)
    setPosition(null)
  }, [open])

  // Opened: put in the middle of the window by its own size, before it is first shown.
  useLayoutEffect(() => {
    if (open && !position && panelRef.current) setPosition(openingPlace(windowSize(), panelSize(panelRef.current)))
  }, [open, position])

  // Kept inside the window whenever the window changes size (#576).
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
    // A section's button takes the press as a button does; on the close button the press, as on the
    // rest of the title row, keeps the keys where they were, so closing gives them back there.
    if (event.button !== 0 || !position || event.target.closest('[role="tab"]')) return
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

  // Up and down (or across) the sections, and to the first and last, as a tab list goes.
  function moveAlong(event) {
    const at = sections.findIndex(section => section.key === tab)
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key]
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? sections.length - 1 : step ? (at + step + sections.length) % sections.length : -1
    if (next < 0) return
    event.preventDefault()
    setTab(sections[next].key)
    event.currentTarget.querySelector(`#${sections[next].tab}`).focus()
  }

  const shown = sections.find(section => section.key === tab)
  const content = open ? (
    <div className="hc-settings-layer" onClick={event => { if (event.target === event.currentTarget && !busy) setOpen(false) }}
      onPointerDown={event => event.stopPropagation()}>
      <section ref={panelRef} className={`hc-model-dialog hc-settings-dialog${position ? '' : ' is-placing'}`} aria-labelledby="hc-model-title"
        aria-modal="true" role="dialog" style={position ? { left: `${position.x}px`, top: `${position.y}px` } : undefined}>
        <aside className="hc-settings-side" onPointerDown={beginDrag}>
          <h2 id="hc-model-title">{words.title}</h2>
          <div className="hc-settings-nav" role="tablist" aria-label={words.tabs} aria-orientation="vertical" onKeyDown={moveAlong}>
            {sections.map(({ key, tab: id, Icon }) => <button key={key} id={id} type="button" role="tab" aria-selected={tab === key}
              tabIndex={tab === key ? 0 : -1} aria-controls="hc-settings-content" onClick={() => setTab(key)}>
              <Icon aria-hidden="true" size={16} strokeWidth={2} />{words[key]}
            </button>)}
          </div>
        </aside>
        <div className="hc-settings-main">
          <div className="hc-settings-head" onPointerDown={beginDrag}>
            <h3>{tab === 'ai' ? allWords.ai.title : words.models}</h3>
            <button aria-label={words.close} className="hc-model-close" disabled={busy} onClick={() => setOpen(false)} type="button">
              <X aria-hidden="true" size={16} strokeWidth={2} />
            </button>
          </div>
          <div className="hc-settings-body" id="hc-settings-content" role="tabpanel" aria-labelledby={shown.tab}>
            {tab === 'ai' ? <AIConnection /> : <>
              <p className="hc-settings-help" id="hc-model-help">{words.help}</p>
              {loading ? <p role="status">{words.loading}</p> : loadError
                ? <div role="alert"><p>{say(loadError)}</p><div className="hc-model-actions hc-settings-retry">
                  <button onClick={reload} type="button">{words.reload}</button>
                </div></div> : editing
                ? <ModelForm key={editing.id || 'new'} model={editing.id ? editing : null} onSaved={() => setEditing(null)} onCancel={() => setEditing(null)} />
                : <>
                  <span className="hc-settings-label">{words.use}</span>
                  <ModelPicker disabled={busy} />
                  <div className="hc-settings-list-head">
                    <h4>{words.added}</h4><span className="hc-settings-count">{models.length}</span>
                  </div>
                  {!models.length && <p>{words.none}</p>}
                  <ul className="hc-model-list">{models.map(model => <ModelCard key={model.id} model={model} active={model.id === activeModelId}
                    busy={busy} words={words} onEdit={() => setEditing(model)} onRemove={() => remove(model)} />)}</ul>
                  <button className="hc-add-model" disabled={busy} onClick={() => setEditing({})} type="button">
                    <Plus aria-hidden="true" size={16} strokeWidth={2.25} />{words.add}
                  </button>
                </>}
              {error && <p className="hc-model-error" role="alert">{say(error)}</p>}
            </>}
          </div>
        </div>
      </section>
    </div>
  ) : null

  return typeof document !== 'undefined' ? createPortal(content, document.body) : null
}

const windowSize = () => ({ width: window.innerWidth, height: window.innerHeight })
const panelSize = panel => ({ width: panel?.offsetWidth ?? 0, height: panel?.offsetHeight ?? 0 })

// One model as a card: what it is, whether it is the one generating, and its two buttons.
function ModelCard({ model, active, busy, words, onEdit, onRemove }) {
  return <li>
    <div className="hc-settings-glyph"><Image aria-hidden="true" size={18} strokeWidth={1.75} /></div>
    <div className="hc-model-info">
      <div className="hc-settings-name"><strong>{model.name}</strong>{active && <span className="hc-settings-tag">{words.inUse}</span>}</div>
      <span className="hc-settings-detail" title={model.model}>{model.model}</span>
      <small className="hc-settings-url" title={model.baseUrl}>{model.baseUrl}</small>
    </div>
    <div className="hc-model-actions">
      <button disabled={busy} aria-label={words.editModel(model.name)} onClick={onEdit} type="button">{words.edit}</button>
      <button className="hc-settings-danger" disabled={busy} aria-label={words.removeModel(model.name)} onClick={onRemove} type="button">{words.remove}</button>
    </div>
  </li>
}
