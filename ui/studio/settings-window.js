import { createElement as h, Fragment, useState } from 'react'
import { useValue } from '@tldraw/state-react'
import { Cpu, Plug, Settings as Gear } from 'lucide-react'
import { languageNames } from '../language-names.js'
import { Segments, Switch } from './form-parts.js'
import { useStudioText } from './language.js'
import { glyph } from './parts.js'
import { Connection } from './settings-connection.js'
import { Models } from './settings-models.js'
import { Window } from './window.js'

const tabs = [['general', Gear], ['models', Cpu], ['connection', Plug]]

// The settings (#947): how the interface looks and moves, the models that make the pictures, and how an AI outside
// comes to the boards. `tab` is the one it opens on.
export function Settings({ interaction, models, connection, tab: opened = 'general', onClose, onError }) {
  const text = useStudioText().settings, [tab, setTab] = useState(opened)
  const move = event => {
    const by = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (!by) return
    event.preventDefault()
    const at = tabs.findIndex(([id]) => id === tab), next = (at + by + tabs.length) % tabs.length
    setTab(tabs[next][0])
    event.currentTarget.children[next].focus()
  }
  const pages = {
    general: () => h(General, { interaction, onError }),
    models: () => h(Models, { models }),
    connection: () => h(Connection, { connection }),
  }
  return h(Window, { title: text.title, className: 'st-settings', first: '[role="tab"][aria-selected="true"]', onClose },
    h('div', { className: 'st-settings-body' },
      h('div', { className: 'st-settings-tabs', role: 'tablist', 'aria-orientation': 'vertical', 'aria-label': text.title, onKeyDown: move },
        tabs.map(([id, icon]) => h('button', {
          key: id, type: 'button', role: 'tab', id: `st-settings-${id}`, className: 'st-settings-tab st-focus',
          'aria-selected': tab === id, 'aria-controls': 'st-settings-page', tabIndex: tab === id ? 0 : -1, onClick: () => setTab(id),
        }, glyph(icon, 16), text[id]))),
      h('div', { className: 'st-settings-page', role: 'tabpanel', id: 'st-settings-page', 'aria-labelledby': `st-settings-${tab}` }, pages[tab]())))
}

const Setting = ({ name, note, children }) => h('div', { className: 'st-setting' }, h('div', null, name, h('small', null, note)), children)

function General({ interaction, onError }) {
  const text = useStudioText().settings
  const now = useValue('studio settings', () => interaction.getPreferences(), [interaction])
  const set = patch => { try { interaction.setPreferences(patch) } catch (error) { onError(error) } }
  const few = (name, note, key, options, empty) => h(Setting, { name, note }, h(Segments, {
    label: name, options, value: now[key] ?? empty, onPick: id => set({ [key]: id === empty ? null : id }),
  }))
  const turn = (name, note, key) => h(Setting, { name, note }, h(Switch, { label: name, on: now[key], onTurn: on => set({ [key]: on }) }))
  return h(Fragment, null,
    h(Setting, { name: text.theme, note: text.themeNote },
      h(Segments, { label: text.theme, options: Object.entries(text.themes), value: now.theme, onPick: theme => set({ theme }) })),
    h(Setting, { name: text.language, note: text.languageNote }, h(Segments, {
      label: text.language, options: Object.entries(languageNames).map(([id, name]) => [id, name, id === 'en' ? 'en' : 'zh-CN']),
      value: now.language, onPick: language => set({ language }),
    })),
    few(text.wheel, text.wheelNote, 'inputDevice', Object.entries(text.wheels), 'auto'),
    turn(text.snap, text.snapNote, 'snapMode'), turn(text.grid, text.gridNote, 'grid'), turn(text.motion, text.motionNote, 'reduceMotion'))
}
