import { createElement as h, Fragment, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { PenLine, Plus, Trash2 } from 'lucide-react'
import { useDescribe } from '../language.js'
import { Segments, Switch } from './form-parts.js'
import { useStudioText } from './language.js'
import { Button } from './parts.js'

// The models that make the pictures (#947), each a card with what it is, whether it is the one in use, its form and
// what takes it away; `models` is the host's ({ get, subscribe, refresh, choose, save, remove }). A key that is kept is
// never read back: the form says that there is one, and takes a new one or none.
export function Models({ models }) {
  const text = useStudioText().settings, say = useDescribe(), known = useSyncExternalStore(models.subscribe, models.get, models.get)
  // The one whose form is open, 'new' for one being added.
  const [writing, setWriting] = useState(null)
  useEffect(() => { void models.refresh() }, [models])
  const shut = () => setWriting(null)
  return h(Fragment, null,
    known.error && h('p', { className: 'st-wrong', role: 'alert' }, say(known.error)),
    known.models.map(model => (writing === model.id
      ? h(ModelForm, { key: model.id, models, model, onDone: shut })
      : h(Model, { key: model.id, models, model, on: model.id === known.activeModelId, onEdit: () => setWriting(model.id) }))),
    writing === 'new'
      ? h(ModelForm, { models, onDone: shut })
      : h(Button, { icon: Plus, label: text.add, tip: false, className: 'st-model-add', onClick: () => setWriting('new') }, text.add),
    !known.loading && !known.error && !known.models.length && writing !== 'new' && h('small', null, text.none),
    h('small', { className: 'st-settings-foot' }, text.modelsFoot))
}

// A service on this computer needs no key.
const here = address => /^https?:\/\/(?:localhost|127\.|\[::1\])/.test(address)
const place = address => address.replace(/^https?:\/\//, '').split('/')[0]

// Whether something is being done, what became of it, and the doing.
function useDoing() {
  const [busy, setBusy] = useState(false), [wrong, setWrong] = useState(null)
  const run = async (act, done = () => {}) => {
    setBusy(true)
    setWrong(null)
    let failed = null
    try { await act() } catch (reason) { failed = reason }
    setBusy(false)
    if (failed) setWrong(failed)
    else done()
  }
  return { busy, wrong, run }
}

function Model({ models, model, on, onEdit }) {
  const text = useStudioText().settings, say = useDescribe(), { busy, wrong, run } = useDoing()
  const [asking, setAsking] = useState(false), missing = !model.hasApiKey && !here(model.baseUrl)
  const pick = on
    ? h('span', { className: 'st-badge' }, text.using)
    : h(Button, { label: text.use, tip: false, size: 'small', tone: 'line', disabled: busy, onClick: () => run(() => models.choose(model.id)) }, text.use)
  return h('div', { className: 'st-model', 'data-on': on || undefined, role: 'group', 'aria-label': model.name },
    h('div', { className: 'st-model-head' },
      h('div', { className: 'st-cut' }, h('b', { className: 'st-cut' }, model.name),
        h('small', { className: 'st-cut' }, `${model.model} · ${place(model.baseUrl)}`)),
      missing && h('span', { className: 'st-badge', 'data-tone': 'warn' }, text.noKey), pick,
      h(Button, { icon: PenLine, label: text.edit, size: 'small', quiet: true, disabled: busy, onClick: onEdit }),
      h(Button, { icon: Trash2, label: text.drop, size: 'small', quiet: true, disabled: busy, onClick: () => setAsking(true) })),
    asking && h('div', { className: 'st-model-foot' }, h('small', null, text.dropHint),
      h(Button, { label: text.cancel, tip: false, size: 'small', disabled: busy, onClick: () => setAsking(false) }, text.cancel),
      h(Button, {
        label: text.drop, tip: false, size: 'small', tone: 'danger', busy, disabled: busy, onClick: () => run(() => models.remove(model.id)),
      }, text.dropShort)),
    wrong && h('p', { className: 'st-wrong', role: 'alert' }, say(wrong)))
}

const protocols = ['openai-images', 'gemini']

function ModelForm({ models, model, onDone }) {
  const text = useStudioText().settings, say = useDescribe(), { busy, wrong, run } = useDoing(), first = useRef(null)
  const [form, setForm] = useState({
    name: model?.name ?? '', protocol: model?.protocol ?? protocols[0], baseUrl: model?.baseUrl ?? '', model: model?.model ?? '',
    apiKey: '', clearApiKey: false,
  })
  const set = patch => setForm(now => ({ ...now, ...patch }))
  useEffect(() => {
    first.current.form.scrollIntoView({ block: 'nearest' })
    first.current.focus({ preventScroll: true })
  }, [])
  const field = (key, name, rest) => h('label', null, h('span', null, name), h('input', {
    className: 'st-field', spellCheck: false, value: form[key], disabled: busy, onChange: event => set({ [key]: event.target.value }), ...rest,
  }))
  const save = event => {
    event.preventDefault()
    if (!busy) void run(() => models.save(form, model?.id), onDone)
  }
  // Esc shuts the form, not the window (window.js).
  const leave = event => {
    if (event.key !== 'Escape' || event.nativeEvent.isComposing) return
    event.preventDefault()
    event.stopPropagation()
    if (!busy) onDone()
  }
  const whole = [form.name, form.baseUrl, form.model].every(value => value.trim())
  return h('form', {
    className: 'st-model st-model-form', 'aria-label': model ? text.edit : text.add, 'data-own-escape': true, onSubmit: save, onKeyDown: leave,
  },
    field('name', text.name, { ref: first, maxLength: 80, placeholder: text.nameHint }),
    h('div', null, h('span', null, text.protocol),
      h(Segments, {
        label: text.protocol, options: protocols.map(id => [id, text.protocols[id]]), value: form.protocol, onPick: protocol => set({ protocol }),
      })),
    field('baseUrl', text.address, { type: 'url', maxLength: 2048, placeholder: text.addressHint, 'aria-describedby': 'st-address-note' }),
    h('small', { id: 'st-address-note' }, text.addressNotes[form.protocol]),
    field('model', text.model, { maxLength: 256, placeholder: text.modelHint }),
    field('apiKey', text.key, {
      type: 'password', autoComplete: 'new-password', maxLength: 8192, placeholder: model?.hasApiKey ? text.keyKept : text.keyHint,
      disabled: busy || form.clearApiKey,
    }),
    model?.hasApiKey && h('div', null, h('span', null, text.clear),
      h(Switch, { label: text.clear, on: form.clearApiKey, onTurn: clearApiKey => set({ clearApiKey, apiKey: '' }) })),
    h('div', { className: 'st-model-foot' }, h('small', { role: 'alert' }, wrong && say(wrong)),
      h(Button, { label: text.cancel, tip: false, disabled: busy, onClick: onDone }, text.cancel),
      h(Button, { type: 'submit', label: text.save, tip: false, tone: 'brand', busy, disabled: busy || !whole }, text.save)))
}
