import { createElement as h, Fragment, useEffect, useRef, useState } from 'react'
import { useValue } from '@tldraw/state-react'
import { Plus, Settings as Gear, SlidersHorizontal, Trash2 } from 'lucide-react'
import { Button, Segments, Switch, glyph } from './parts.js'
import { Window } from './window.js'
import { words } from './words.js'

// The settings: how it looks and moves, and the models that draw.
export function Settings({ studio, board, open, shut }) {
  const said = words.settings,
    [tab, setTab] = useState(open.tab ?? 'general')
  const move = event => {
    const by = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (by) {
      event.preventDefault()
      const next = tab === 'general' ? 'models' : 'general'
      setTab(next)
      event.currentTarget.querySelector(`[data-tab="${next}"]`).focus()
    }
  }
  return h(
    Window,
    { studio, title: said.title, className: 'st-settings', shut },
    h(
      'div',
      { className: 'st-settings-body' },
      h(
        'div',
        { className: 'st-settings-tabs', role: 'tablist', 'aria-orientation': 'vertical', onKeyDown: move },
        [
          ['general', said.general, Gear],
          ['models', said.models, SlidersHorizontal],
        ].map(([id, name, icon]) =>
          h(
            'button',
            {
              key: id,
              type: 'button',
              role: 'tab',
              'data-tab': id,
              className: 'st-settings-tab st-focus',
              'aria-selected': tab === id,
              tabIndex: tab === id ? 0 : -1,
              onClick: () => setTab(id),
            },
            glyph(icon, 16),
            name,
          ),
        ),
      ),
      h('div', { className: 'st-settings-page', role: 'tabpanel' }, tab === 'general' ? h(General, { studio, board }) : h(Models, { studio })),
    ),
  )
}
function General({ studio, board }) {
  const { host } = studio,
    said = words.settings,
    { interaction } = board
  const { theme, prefs } = JSON.parse(
    useValue('settings', () => JSON.stringify({ theme: interaction.state.get().themePreference, prefs: interaction.getPreferences() }), [
      interaction,
    ]),
  )
  const row = (name, note, control) => h('div', { className: 'st-setting' }, h('div', null, name, h('small', null, note)), control),
    turn = key => value => host.setPreferences({ [key]: value })
  return h(
    Fragment,
    null,
    row(
      said.theme,
      said.themeNote,
      h(Segments, { label: said.theme, options: ['light', 'dark', 'system'].map(id => [id, words.menu[id]]), value: theme, onPick: host.setTheme }),
    ),
    row(
      said.wheel,
      said.wheelNote,
      h(Segments, {
        label: said.wheel,
        options: ['auto', 'trackpad', 'mouse'].map(id => [id, said.wheels[id]]),
        value: prefs.inputDevice ?? 'auto',
        onPick: id => host.setPreferences({ inputDevice: id === 'auto' ? null : id }),
      }),
    ),
    row(said.snap, said.snapNote, h(Switch, { label: said.snap, on: prefs.snapMode, onTurn: turn('snapMode') })),
    row(said.grid, said.gridNote, h(Switch, { label: said.grid, on: prefs.grid, onTurn: turn('grid') })),
    row(said.motion, said.motionNote, h(Switch, { label: said.motion, on: prefs.reduceMotion, onTurn: turn('reduceMotion') })),
  )
}
function Models({ studio }) {
  const { agent } = studio,
    { models, model, keys } = useValue('models', () => agent.state.get(), [agent]),
    [adding, setAdding] = useState(false),
    said = words.settings
  return h(
    Fragment,
    null,
    models.map(one => h(Model, { key: one.id, one, studio, on: one.id === model, kept: keys[one.id] })),
    adding
      ? h(NewModel, { studio, onDone: () => setAdding(false) })
      : h(Button, { icon: Plus, label: said.add, tip: false, className: 'st-model-add', onClick: () => setAdding(true) }, said.add),
  )
}
const short = key => key.trim().length < 12,
  dots = key => `••••${key.trim().slice(-4)}`
function Model({ one, studio, on, kept }) {
  const { agent, toast } = studio,
    said = words.settings,
    [key, setKey] = useState(''),
    [bad, setBad] = useState(false),
    needs = !one.ready
  const save = event => {
    event.preventDefault()
    if (short(key)) {
      setBad(true)
      return
    }
    agent.setKey(one.id, dots(key))
    setKey('')
    toast({ tone: 'good', text: said.saved })
  }
  return h(
    'div',
    { className: 'st-model', 'data-on': on || undefined },
    h(
      'div',
      { className: 'st-model-head' },
      h('div', null, h('b', null, one.name), h('small', null, kept ? words.agent.keyed : one.note)),
      needs && !kept && h('span', { className: 'st-badge', 'data-tone': 'warn' }, said.noKey),
      on
        ? h('span', { className: 'st-badge' }, said.using)
        : h(Button, { label: said.use, tip: false, size: 'small', tone: 'line', onClick: () => agent.set({ model: one.id }) }, said.use),
      one.own &&
        h(Button, {
          icon: Trash2,
          label: said.drop,
          size: 'small',
          quiet: true,
          onClick: () => {
            agent.removeModel(one.id)
            toast({ text: said.dropped(one.name) })
          },
        }),
    ),
    needs &&
      (kept
        ? h(
            'div',
            { className: 'st-model-key' },
            h('input', { className: 'st-field', value: kept, readOnly: true, 'aria-label': words.agent.keyed }),
            h(
              Button,
              {
                label: said.clear,
                tip: false,
                tone: 'line',
                onClick: () => {
                  agent.setKey(one.id, null)
                  toast({ text: said.cleared })
                },
              },
              said.clear,
            ),
          )
        : h(
            Fragment,
            null,
            h(
              'form',
              { className: 'st-model-key', onSubmit: save },
              h('input', {
                className: 'st-field',
                type: 'password',
                autoComplete: 'off',
                placeholder: said.key,
                'aria-label': said.key,
                'aria-invalid': bad || undefined,
                value: key,
                onChange: event => {
                  setKey(event.target.value)
                  setBad(false)
                },
              }),
              h(Button, { type: 'submit', label: said.save, tip: false, tone: 'brand', disabled: !key.trim() }, said.save),
            ),
            bad && h('small', { role: 'alert' }, said.short),
          )),
  )
}
function NewModel({ studio, onDone }) {
  const said = words.settings,
    [form, setForm] = useState({ name: '', address: '', key: '' }),
    [bad, setBad] = useState(null),
    first = useRef(null)
  useEffect(() => {
    first.current.focus()
  }, [])
  const field = (key, name, rest) =>
    h(
      'label',
      null,
      h('span', null, name),
      h('input', {
        className: 'st-field',
        'aria-invalid': bad?.key === key || undefined,
        spellCheck: false,
        value: form[key],
        ...rest,
        onChange: event => {
          setForm({ ...form, [key]: event.target.value })
          setBad(null)
        },
      }),
    )
  const add = event => {
    event.preventDefault()
    if (!/^https?:\/\/\S+\.\S+|^https?:\/\/localhost/.test(form.address.trim())) {
      setBad({ key: 'address', text: said.addressBad })
      return
    }
    if (short(form.key)) {
      setBad({ key: 'key', text: said.short })
      return
    }
    studio.agent.addModel({ name: form.name.trim(), key: dots(form.key) })
    studio.toast({ tone: 'good', text: said.added })
    onDone()
  }
  return h(
    'form',
    {
      className: 'st-model st-model-new',
      onSubmit: add,
      onKeyDown: event => {
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          onDone()
        }
      },
    },
    field('name', said.name, { ref: first, maxLength: 24, placeholder: said.nameHint }),
    field('address', said.address, { placeholder: said.addressHint, inputMode: 'url' }),
    field('key', words.agent.keyWord, { type: 'password', autoComplete: 'off', placeholder: said.key }),
    h(
      'div',
      { className: 'st-model-foot' },
      h('small', { role: 'alert' }, bad?.text),
      h(Button, { label: said.cancel, tip: false, onClick: onDone }, said.cancel),
      h(
        Button,
        { type: 'submit', label: said.add, tip: false, tone: 'brand', disabled: !Object.values(form).every(value => value.trim()) },
        said.add,
      ),
    ),
  )
}
