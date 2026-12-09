import { createElement as h, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Toolbar as T } from 'radix-ui'
import { useValue } from '@tldraw/state-react'
import { ArrowUpRight, Eraser, Hand, MousePointer2, Pencil, Redo2, Square, Type, Undo2 } from 'lucide-react'
import { canvasShortcutFor } from '../../engine/index.js'
import { ToolButton, UiRoot } from '../kit/index.js'
import { UiLanguage, useUiText } from '../language.js'

// The minimal interface (#444; the user's choice on 2026-12-07, #436 A): one floating bar at the foot
// of the window with seven tools, then undo and redo; no menus, no panels. It shows that another
// interface needs nothing but the editing layer's object (ADR 0021): of ui/ it reaches only the
// shared parts (ui/kit) and the words in the 界面语言 (ui/language.js), none of the default interface's files, as
// tools/check-ui-boundary.mjs holds. Only the development build opens it, with `?ui=minimal`
// (src/new-editor/opening.js). Its styles: ui/minimal/minimal.css, after ui/kit/kit.css.
const tool = (toolId, icon) => ({ id: toolId, icon, button: { toolId } })
const tools = Object.freeze([
  tool('select', MousePointer2), tool('hand', Hand), tool('draw', Pencil),
  { id: 'rectangle', icon: Square, button: { toolId: 'geo', geo: 'rectangle' } },
  tool('arrow', ArrowUpRight), tool('text', Type), tool('eraser', Eraser),
])
// The tool the bar shows chosen: a shape's own name while the geometry tool has it.
const current = state => state.toolId === 'geo' ? state.creation.geo : state.toolId

// What a press does; what goes wrong, thrown or rejected, is said through `onError`.
function run(act, onError) {
  try { Promise.resolve(act()).catch(onError) } catch (error) { onError(error) }
}

// The bar, in the board's theme: the tools the editor allows, the one in hand chosen; undo and
// redo greyed while there is nothing for them. One stop for the Tab key, the arrows moving along it.
export const MinimalUi = ({ interaction, onError }) => h(UiLanguage, { interaction }, h(MinimalBar, { interaction, onError }))

function MinimalBar({ interaction, onError }) {
  const words = useUiText()
  const text = words.minimal
  const theme = useValue('minimal theme', () => interaction.state.get().theme, [interaction])
  const chosen = useValue('minimal tool', () => current(interaction.state.get()), [interaction])
  const history = useValue('minimal history', () => [interaction.canUndo(), interaction.canRedo()].map(Number).join(''), [interaction])
  const pick = item => h(T.Button, { asChild: true, key: item.id }, h(ToolButton, {
    icon: item.icon, label: words.tools[item.id], shortcut: canvasShortcutFor(item.button), selected: item.id === chosen,
    'data-testid': `minimal.${item.id}`, onClick: () => run(() => interaction.pressToolbarButton(item.button), onError),
  }))
  const step = (id, icon, can) => h(T.Button, { asChild: true, key: id }, h(ToolButton, {
    icon, label: text[id], shortcut: canvasShortcutFor({ history: id }), selected: null, disabled: !can,
    'data-testid': `minimal.${id}`, onClick: () => run(() => interaction[id](), onError),
  }))
  return h(UiRoot, { theme, className: 'ui-minimal' },
    h('div', { className: 'ui-minimal-dock' },
      h(T.Root, { className: 'ui-minimal-bar', orientation: 'horizontal', 'aria-label': text.name },
        tools.filter(item => interaction.tools.includes(item.button.toolId)).map(pick),
        h(T.Separator, { className: 'ui-minimal-divider', orientation: 'vertical' }),
        step('undo', Undo2, history[0] === '1'),
        step('redo', Redo2, history[1] === '1'))))
}

// Adds the bar to `host` (over the board's element, which it should follow); returns how to take
// it down again, as the default interface's mountCanvasUi does.
export function mountMinimalUi(host, { interaction, onError }) {
  const element = host.ownerDocument.createElement('div')
  element.className = 'ui-minimal-host'
  host.append(element)
  const root = createRoot(element)
  root.render(h(StrictMode, null, h(MinimalUi, { interaction, onError })))
  return { unmount: () => { root.unmount(); element.remove() } }
}
