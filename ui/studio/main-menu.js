import { createElement as h, useRef, useState } from 'react'
import { useValue } from '@tldraw/state-react'
import {
  ChevronDown, Cpu, Images, Keyboard, LayoutGrid, Monitor, Moon, Plus, Settings as Gear, SquarePen, Sun, View,
} from 'lucide-react'
import { canvasShortcutFor } from '../../engine/index.js'
import { Menu } from '../kit/index.js'
import { useUiText } from '../language.js'
import { mainMenuState } from '../main-menu-state.js'
import { useAfterClose } from '../after-close.js'
import { useStudioText } from './language.js'
import { Row, Rows, SubMenu } from './menu-parts.js'
import { Button, glyph, keyText } from './parts.js'

const themes = [['light', Sun], ['dark', Moon], ['system', Monitor]]

// The menu under the product's mark (#947): the boards, the pictures and the models, what is done with what is chosen,
// how the board is looked at, how the interface looks, the settings and the keys. What can be pressed is the default
// menu's rule (main-menu-state.js), the keys the editing layer's. A row picked runs once the menu has closed and the
// board has the keys again; the preferences and the zoom leave it open. `onOpen(window)` opens one (windows.js); `map`
// says whether the minimap is up ({ open, turn }).
export function MainMenu({ interaction, navigate, map, logo, onOpen, onCreate, focusBoard, onError }) {
  const all = useUiText(), studio = useStudioText(), text = studio.menu
  const [open, setOpen] = useState(false), board = useRef({ focus: focusBoard }), afterClose = useAfterClose(board, onError)
  const can = new Set(useValue('studio menu', () => (open ? mainMenuState(interaction) : []).join(' '), [interaction, open]).split(' '))
  const now = useValue('studio menu preferences', () => interaction.getPreferences(), [interaction])
  const set = patch => () => { try { interaction.setPreferences(patch) } catch (error) { onError(error) } }
  const later = act => () => afterClose.later(act)
  const row = (label, key, act, rest) => h(Row, { label, keys: key && keyText(canvasShortcutFor(key)), onPick: later(act), ...rest })
  const action = (id, rest) => row(all.actions[id], `action-${id}`, () => interaction.runAction(id), { disabled: !can.has(id), ...rest })
  const view = (id, rest) => row(studio.zoomRows[id], { navigate: id }, () => navigate(id), { disabled: !can.has(id), ...rest })
  const zoom = id => view(id, { stays: true, onPick: () => navigate(id) })
  const turn = (id, key) => h(Row, {
    label: text[id], keys: key && keyText(canvasShortcutFor(key)), ticked: now[id], stays: true, onPick: set({ [id]: !now[id] }),
  })
  const window = (label, icon, name, rest) => h(Row, { icon, label, onPick: later(() => onOpen(name)), ...rest })
  const trigger = h(Button, { className: 'st-brand', label: text.name, side: 'bottom', 'data-testid': 'main-menu.button' },
    h('img', { src: logo, alt: '', draggable: false }), glyph(ChevronDown, 14, { className: 'st-caret' }))
  return h(Menu, { trigger, align: 'start', open, onOpenChange: setOpen, onCloseAutoFocus: afterClose.onCloseAutoFocus },
    h(Rows, null,
      window(text.boards, LayoutGrid, { name: 'boards' }),
      h(Row, { icon: Plus, label: text.create, onPick: later(onCreate) })),
    h(Rows, null,
      window(text.library, Images, { name: 'library' }),
      window(text.models, Cpu, { name: 'settings', tab: 'models' })),
    h(Rows, null,
      h(SubMenu, { icon: SquarePen, label: text.edit },
        h(Rows, null,
          row(all.actions.undo, { history: 'undo' }, () => interaction.undo(), { disabled: !can.has('undo') }),
          row(all.actions.redo, { history: 'redo' }, () => interaction.redo(), { disabled: !can.has('redo') })),
        h(Rows, null, action('cut'), action('copy'), action('paste', { disabled: false }), action('duplicate', { label: text.duplicate })),
        h(Rows, null,
          row(text.all, 'selection-all', () => interaction.select('all'), { disabled: !can.has('content') }),
          action('delete', { danger: true }))),
      h(SubMenu, { icon: View, label: text.view },
        h(Rows, null, zoom('zoom-in'), zoom('zoom-out'), view('reset-zoom'), view('fit-all'), view('fit-selection')),
        h(Rows, null, turn('grid', 'grid-toggle'), turn('snapMode'),
          h(Row, { label: studio.map, ticked: map.open, stays: true, onPick: map.turn }))),
      h(SubMenu, { icon: Sun, label: text.theme },
        h(Rows, null, themes.map(([id, icon]) =>
          h(Row, { key: id, icon, label: text.themes[id], ticked: now.theme === id, stays: true, onPick: set({ theme: id }) }))))),
    h(Rows, null,
      window(text.settings, Gear, { name: 'settings', tab: 'general' }, { keys: '⌘,' }),
      window(text.shortcuts, Keyboard, { name: 'shortcuts' }, { keys: keyText(canvasShortcutFor('shortcuts-dialog')) })))
}
