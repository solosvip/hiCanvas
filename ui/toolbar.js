import { createElement as h, useEffect, useRef, useState } from 'react'
import { Toolbar as T } from 'radix-ui'
import { useValue } from '@tldraw/state-react'
import { ChevronUp, GripVertical, Lock, LockOpen } from 'lucide-react'
import { canvasShortcutFor, creationToolIds } from '../engine/index.js'
import { Icon, IconButton, Popover, ToolButton } from './kit/index.js'
import { choiceOf, currentItemId, toolbarItems, toolbarText as text } from './toolbar-items.js'
import { arrangeToolbar, numberedItems } from './toolbar-layout.js'
import { useToolbarDrag } from './toolbar-drag.js'

const shortcutOf = item => item.media ? canvasShortcutFor('media-choose') : canvasShortcutFor(choiceOf(item))
const testId = (item, inPanel) => `tools.${inPanel ? 'more.' : ''}${item.id}`

// The bottom toolbar (#438), as the old one: a handle to move it, 标注 with its name, the tools
// in two groups, and as many more as the window has room for; the rest in a panel above 更多,
// whose tool last chosen keeps the bar's last place. A tool that makes something can also be
// dragged onto the board (`beginToolDrag`, the host's); clicked, it is the tool, or, for an AI
// frame, makes its frame in the middle of the view. 1–9 and 0 press the first ten buttons.
// Over the bar's right end, while a tool that makes things is chosen, its lock.
export function Toolbar({ interaction, beginToolDrag, width, onError }) {
  const current = useValue('toolbar tool', () => currentItemId(interaction.state.get()), [interaction])
  const toolId = useValue('toolbar tool id', () => interaction.state.get().toolId, [interaction])
  const locked = useValue('toolbar lock', () => interaction.state.get().creation.toolLocked, [interaction])
  const [lastPicked, setLastPicked] = useState(null)
  const [open, setOpen] = useState(false)
  const picked = useRef(false), bar = useRef(null)
  const { offset, handle } = useToolbarDrag(bar)
  const { bar: shown, panel } = arrangeToolbar(toolbarItems, width, current, lastPicked)
  const inPanel = panel.some(item => item.id === current)
  useEffect(() => { if (inPanel) setLastPicked(current) }, [inPanel, current])
  const numbered = numberedItems(shown).map(item => item.media ? { media: true } : choiceOf(item))
  const numberedKey = JSON.stringify(numbered)
  useEffect(() => { interaction.setToolbarSlots(JSON.parse(numberedKey)) }, [interaction, numberedKey])
  useEffect(() => () => { try { interaction.setToolbarSlots([]) } catch { /* 编辑器已先关闭。 */ } }, [interaction])

  const run = action => { try { Promise.resolve(action()).catch(onError) } catch (error) { onError(error) } }
  const choose = item => run(() => item.media ? interaction.chooseMedia() : interaction.pickTool(choiceOf(item)))
  // A tool that makes something is taken by the press, as a drag onto the board; one that only
  // chooses, by the click. A click from the keyboard (no press) chooses either kind.
  const draggable = item => creationToolIds.includes(item.toolId)
  const actions = (item, inPanelGrid) => ({
    onPointerDown: event => {
      if (!draggable(item) || event.button !== 0) return
      if (inPanelGrid) { picked.current = true; setOpen(false) }
      run(() => beginToolDrag(event.nativeEvent, choiceOf(item)))
    },
    onClick: event => {
      if (draggable(item) && event.detail !== 0) return
      if (inPanelGrid) { picked.current = true; setOpen(false) }
      choose(item)
    },
  })
  const button = (item, inPanelGrid = false) => h(T.Button, { asChild: true, key: item.id },
    h(ToolButton, {
      icon: item.icon, label: item.label, shortcut: shortcutOf(item), selected: !item.media && item.id === current,
      className: inPanelGrid ? 'ui-tool-panel' : undefined, 'data-testid': testId(item, inPanelGrid), ...actions(item, inPanelGrid),
    }))
  const part = item => {
    if (item.separator) return h(T.Separator, { key: item.id, className: 'ui-toolbar-divider', orientation: 'vertical' })
    if (!item.labelled) return button(item)
    return h(ToolButton, {
      key: item.id, icon: item.icon, label: item.label, tooltip: false, selected: item.id === current, 'data-testid': testId(item), ...actions(item),
    }, item.label)
  }
  const more = h(T.Button, { asChild: true },
    h(ToolButton, { icon: ChevronUp, label: text.more, selected: null, className: 'ui-toolbar-more', 'data-testid': 'tools.more-button' }))
  const panelGrid = h(T.Root, { className: 'ui-toolbar-panel-grid', orientation: 'horizontal', 'aria-label': text.moreTools },
    panel.map(item => button(item, true)))

  return h('div', { className: 'ui-toolbar-dock' },
    h('div', { className: 'ui-toolbar-place', ref: bar, style: { '--ui-toolbar-x': `${offset.x}px`, '--ui-toolbar-y': `${offset.y}px` } },
      creationToolIds.includes(toolId) && h(IconButton, {
        icon: locked ? Lock : LockOpen, label: text.lock, shortcut: canvasShortcutFor('creation-lock'), tooltipSide: 'top',
        className: 'ui-toolbar-lock', 'data-testid': 'tool-lock', onClick: () => run(() => interaction.setCreationOptions({ toolLocked: !locked })),
      }),
      h(T.Root, { className: 'ui-toolbar', orientation: 'horizontal', 'aria-label': text.toolbar },
        h('button', {
          ...handle, type: 'button', className: 'ui-toolbar-grip', title: text.handle, 'aria-label': text.handle, 'data-testid': 'toolbar.handle',
        }, h(Icon, { icon: GripVertical })),
        shown.map(part),
        h(Popover, {
          trigger: more, open, onOpenChange: setOpen, className: 'ui-toolbar-panel',
          onCloseAutoFocus: event => { if (picked.current) event.preventDefault(); picked.current = false },
        }, panelGrid))))
}
