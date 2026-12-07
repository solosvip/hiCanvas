import { createElement as h, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { useDescribe, useUiText } from './language.js'

// The old one's chevron and tick, drawn as SVG at its size.
const mark = { size: 16, strokeWidth: 2, 'aria-hidden': true }

// The image model a generation panel sends with (#447), as the old one's picker: a button naming the
// model chosen (or that they are loading, or that there is none), opening a list of them below it,
// the one chosen ticked; a press on a row chooses it, and a press anywhere else or Esc shuts the list
// (Esc only that: the panel and its frame stay, where the old one lets the frame go). `models` is the
// host's: `get()` what it knows ({ models: [{ id, name }], activeModelId, loading, error }, the same
// object while nothing changes), `subscribe(listener)`, and `select(id)`, which chooses one for every
// panel. What fails to be chosen, or to be read (`error`: words, or the host's failure), is said below it.
export function ModelPicker({ models, disabled }) {
  const text = useUiText().generationPanel, describe = useDescribe()
  const known = useSyncExternalStore(models.subscribe, models.get, models.get)
  const [failure, setFailure] = useState(null)
  const [busy, setBusy] = useState(false)
  const choose = async id => {
    setBusy(true)
    try { await models.select(id); setFailure(null) } catch (error) { setFailure(error ?? null) } finally { setBusy(false) }
  }
  // The host's failures said when shown, in the 界面语言 then (useDescribe).
  const message = describe(failure) || describe(known.error)
  return h('div', { className: 'ui-gen-picker' },
    h(ModelSelect, {
      disabled: disabled || busy || known.loading || !known.models.length, value: known.activeModelId || '', onChange: choose,
      options: known.models.map(model => ({ value: model.id, label: model.name })), placeholder: known.loading ? text.loading : text.noModel,
    }),
    message && h('p', { role: 'alert', className: 'ui-gen-picker-alert' }, message))
}

// A list that opens from a button in a generation panel (the model's, a slide set's number of pages):
// whether it is open, and `root`, what holds the button and the list. A press outside `root` shuts it,
// and Esc shuts only it.
export function useOpenList() {
  const [open, setOpen] = useState(false)
  const root = useRef(null)
  useEffect(() => {
    if (!open) return undefined
    const document = root.current.ownerDocument
    const outside = event => { if (!root.current?.contains(event.target)) setOpen(false) }
    const escape = event => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape, true)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape, true) }
  }, [open])
  return { open, setOpen, root }
}

function ModelSelect({ disabled, value, onChange, options, placeholder }) {
  const text = useUiText().generationPanel
  const { open, setOpen, root } = useOpenList()
  const chosen = options.find(option => option.value === value)
  return h('div', { className: 'ui-gen-select', ref: root },
    h('button', {
      type: 'button', className: 'ui-gen-select-trigger', 'aria-label': text.model, 'aria-haspopup': 'listbox', 'aria-expanded': open, disabled,
      onClick: () => setOpen(was => !was),
    }, h('span', null, chosen?.label || placeholder), h(ChevronDown, mark)),
    open && h('div', { className: 'ui-gen-select-menu', role: 'listbox', 'aria-label': text.model },
      options.map(option => h('button', {
        key: option.value, type: 'button', role: 'option', 'aria-selected': option.value === value, className: 'ui-gen-select-option',
        onClick: () => { onChange(option.value); setOpen(false) },
      }, h(Check, { ...mark, className: option.value === value ? 'ui-gen-ticked' : undefined }), h('span', null, option.label)))))
}
