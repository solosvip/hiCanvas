import { createElement as h, useEffect, useMemo, useRef, useState } from 'react'
import { Toolbar as T } from 'radix-ui'
import { useValue } from '@tldraw/state-react'
import { ChevronUp, GripVertical, Lock, LockOpen } from 'lucide-react'
import { canvasShortcutFor, creationToolIds } from '../engine/index.js'
import { Icon, IconButton, Popover, ToolButton, compactBreakpoint } from './kit/index.js'
import { allowedItems, currentItemId, toolbarItems } from './toolbar-items.js'
import { arrangeToolbar, numberedItems } from './toolbar-layout.js'
import { useToolbarDrag } from './toolbar-drag.js'
import { useUiText } from './language.js'

const testId = (item, inPanel) => `tools.${inPanel ? 'more.' : ''}${item.id}`
// A tool that makes something is taken by the press, as a drag onto the board; one that only
// chooses, and 标注, by the click. A click from the keyboard (no press) chooses either kind.
const draggable = item => !item.clickOnly && creationToolIds.includes(item.button.toolId)

// The bottom toolbar (#438), as the old one: a handle to move it, 标注 with its name, the tools
// in two groups, and as many more as the window has room for; the rest in a panel above 更多,
// whose tool last chosen keeps the bar's last place. A tool that makes something can also be
// dragged onto the board (`beginToolDrag`, the host's); clicked, it is the tool, or, for an AI
// frame, makes its frame in the middle of the view. 1–9 and 0 press the first ten buttons.
// Over the bar's right end, while a tool that makes things is chosen, its lock. In a narrow window
// (#451) `tab` stands on the bar's left end, under it, and `aside` follows the bar; they move with
// it; narrower still the tools are narrower.
export function Toolbar({ interaction, beginToolDrag, width, tab = null, aside = null, onError }) {
  const words = useUiText(), text = words.toolbar
  const name = item => words.tools[item.id]
  const current = useValue('toolbar tool', () => currentItemId(interaction.state.get()), [interaction])
  const toolId = useValue('toolbar tool id', () => interaction.state.get().toolId, [interaction])
  const locked = useValue('toolbar lock', () => interaction.state.get().creation.toolLocked, [interaction])
  const items = useMemo(() => allowedItems(toolbarItems, interaction.tools), [interaction])
  const [lastPicked, setLastPicked] = useState(null)
  const [open, setOpen] = useState(false)
  const picked = useRef(false), bar = useRef(null)
  const { offset, handle } = useToolbarDrag(bar, width)
  const { bar: shown, panel } = arrangeToolbar(items, width, current, lastPicked)
  if (lastPicked !== current && panel.some(item => item.id === current)) setLastPicked(current)

  const run = action => { try { Promise.resolve(action()).catch(onError) } catch (error) { onError(error) } }
  const numbered = JSON.stringify(numberedItems(shown).map(item => item.button))
  useEffect(() => { run(() => interaction.numberToolbarButtons(JSON.parse(numbered))) }, [interaction, numbered])
  useEffect(() => () => { try { interaction.numberToolbarButtons([]) } catch { /* 编辑器已先关闭。 */ } }, [interaction])

  const actions = (item, inPanelGrid = false) => ({
    onPointerDown: event => {
      if (!draggable(item) || event.button !== 0) return
      if (inPanelGrid) { picked.current = true; setOpen(false) }
      run(() => beginToolDrag(event.nativeEvent, item.button))
    },
    onClick: event => {
      if (draggable(item) && event.detail !== 0) return
      if (inPanelGrid) { picked.current = true; setOpen(false) }
      run(() => interaction.pressToolbarButton(item.button))
    },
  })
  const look = (item, inPanelGrid = false) => ({
    icon: item.icon, label: name(item), shortcut: canvasShortcutFor(item.button), selected: item.id === current,
    'data-testid': testId(item, inPanelGrid), ...actions(item, inPanelGrid),
  })
  const button = (item, inPanelGrid = false) => h(T.Button, { asChild: true, key: item.id },
    h(ToolButton, { ...look(item, inPanelGrid), className: inPanelGrid ? 'ui-tool-panel' : undefined }))
  // 标注 shows its name and keeps out of the arrow keys' round, as the old one does.
  const part = item => item.separator ? h(T.Separator, { key: item.id, className: 'ui-toolbar-divider', orientation: 'vertical' })
    : item.labelled ? h(ToolButton, { key: item.id, ...look(item), shortcut: null, tooltip: false }, name(item))
    : button(item)
  const more = h(T.Button, { asChild: true },
    h(ToolButton, { icon: ChevronUp, label: text.more, selected: null, className: 'ui-toolbar-more', 'data-testid': 'tools.more-button' }))
  const panelGrid = h(T.Root, { className: 'ui-toolbar-panel-grid', orientation: 'horizontal', 'aria-label': text.moreTools },
    panel.map(item => button(item, true)))

  const lock = creationToolIds.includes(toolId) && h(IconButton, {
    icon: locked ? Lock : LockOpen, label: text.lock, shortcut: canvasShortcutFor('creation-lock'), tooltipSide: 'top',
    className: 'ui-toolbar-lock', 'data-testid': 'tool-lock', onClick: () => run(() => interaction.setCreationOptions({ toolLocked: !locked })),
  })
  const compact = width <= compactBreakpoint
  const toolbar = h(T.Root, { className: compact ? 'ui-toolbar ui-toolbar-compact' : 'ui-toolbar', orientation: 'horizontal', 'aria-label': text.name },
    h('button', {
      ...handle, type: 'button', className: 'ui-toolbar-grip', title: text.handle, 'aria-label': text.handle, 'data-testid': 'toolbar.handle',
    }, h(Icon, { icon: GripVertical })),
    shown.map(part),
    h(Popover, {
      trigger: more, open, onOpenChange: setOpen, className: 'ui-toolbar-panel', 'data-testid': 'tools.more-content',
      onCloseAutoFocus: event => { if (picked.current) event.preventDefault(); picked.current = false },
    }, panelGrid))

  return h('div', { className: 'ui-toolbar-dock' },
    h('div', { className: 'ui-toolbar-place', ref: bar, style: { '--ui-toolbar-x': `${offset.x}px`, '--ui-toolbar-y': `${offset.y}px` } },
      h('div', { className: 'ui-toolbar-stack' }, lock, tab && h('div', { className: 'ui-toolbar-tab' }, tab), toolbar),
      aside))
}
