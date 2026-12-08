import { createContext, createElement as h, Fragment, useContext, useEffect, useLayoutEffect, useRef } from 'react'
import { DropdownMenu } from 'radix-ui'
import { Check, ChevronRight, ToggleLeft, ToggleRight } from 'lucide-react'
import { Icon } from './icon.js'
import { Kbd } from './kbd.js'
import { usePortalContainer } from './portal.js'
import { contextMenuOffset, contextMenuShift, contextSubmenuOverlap, menuOffset, submenuOverlap, submenuShift, windowGap } from './tokens.js'

// Menus as the old interface draws them (#437): the same items in a menu opened from a button
// and in the right-click menu, so the items ask which kind they are in, and how far their own
// menus overlap them (the right-click menu's less, #440).
const Kind = createContext(DropdownMenu)
const Overlap = createContext(submenuOverlap)

function content(Primitive, { className, children, ...props }) {
  const container = usePortalContainer()
  return h(Primitive.Portal, { container },
    h(Primitive.Content, { collisionPadding: windowGap, ...props, className: className ? `ui-menu ${className}` : 'ui-menu' }, children))
}

// Opened from `trigger` (one element), below it and aligned to its start by default; `disabled`, not at all.
export function Menu({ trigger, children, open, onOpenChange, modal, disabled = false, ...props }) {
  return h(Kind.Provider, { value: DropdownMenu },
    h(DropdownMenu.Root, { open, onOpenChange, modal },
      h(DropdownMenu.Trigger, { asChild: true, disabled }, trigger),
      content(DropdownMenu, { side: 'bottom', align: 'start', sideOffset: menuOffset, ...props, children })))
}

// The right-click menu (#440), open while `at` is a point ({ x, y } from the top left of the
// element it lies in, which should cover the board), as the old one on 2026-12-05: right of the
// point and a little up, turned to its left or moved up where the window ends, drawn anew where
// the point moves. It does not hold the page: a press beside it reaches what is there (the editing
// layer then only shuts it, a right press opens it again there), and shuts it as a press, not by
// the focus it moves (the board takes the focus before it hears the press). Opened by the keys
// (`keys`) it starts on its first row, by the pointer on itself; shut, it gives the focus back to
// what had it, as the old one to its board, where the focus went down with it, not where a press
// beside it took the focus or the menu opened again holds it. Its place is a point of its own,
// under nothing. `onCloseAutoFocus` comes after that, for what was chosen in it.
export function ContextMenu({ at, keys = false, children, onOpenChange, onCloseAutoFocus, ...props }) {
  const container = usePortalContainer(), menu = useRef(null), before = useRef(null), outside = useRef(false), pressed = useRef(false)
  const document = container?.ownerDocument
  // Before the menu takes the focus, which it does once it is drawn.
  useLayoutEffect(() => {
    if (!at) return
    before.current = document?.activeElement ?? null; outside.current = false
  }, [at?.x, at?.y, document])
  // After it has: the first row, where the keys opened it (the window hears them before the menu does).
  useEffect(() => {
    if (at && keys) menu.current?.querySelector('[role^="menuitem"]:not([data-disabled])')?.focus({ preventScroll: true })
  }, [at?.x, at?.y, keys])
  // A press anywhere while it is open, heard before anything under it.
  useEffect(() => {
    if (!at || !document) return
    const press = () => { pressed.current = true; setTimeout(() => { pressed.current = false }) }
    document.addEventListener('pointerdown', press, { capture: true })
    return () => document.removeEventListener('pointerdown', press, { capture: true })
  }, [Boolean(at), document])
  const shut = event => {
    event.preventDefault()
    const now = document?.activeElement
    if (!outside.current && (!now || now === document.body)) before.current?.focus?.({ preventScroll: true })
    onCloseAutoFocus?.(event)
  }
  return h(Kind.Provider, { value: DropdownMenu }, h(Overlap.Provider, { value: contextSubmenuOverlap },
    h(DropdownMenu.Root, { open: Boolean(at), onOpenChange, modal: false },
      h(DropdownMenu.Trigger, { asChild: true }, h('span', { className: 'ui-context-point', 'aria-hidden': true, style: at && { left: at.x, top: at.y } })),
      h(Fragment, { key: at ? `${at.x} ${at.y}` : 'shut' }, content(DropdownMenu, {
        side: 'right', align: 'start', sideOffset: contextMenuOffset, alignOffset: -contextMenuShift, ...props, children, ref: menu,
        onPointerDownOutside: () => { outside.current = true }, onFocusOutside: event => { if (pressed.current) event.preventDefault() },
        onCloseAutoFocus: shut,
      })))))
}

// A group of rows between lines; a wide one at least ui-menu-group-wide across, as the old export
// menus' (#457).
export function MenuGroup({ children, wide = false }) {
  const K = useContext(Kind)
  return h(K.Group, { className: wide ? 'ui-menu-group ui-menu-group-wide' : 'ui-menu-group' }, children)
}

// A row: its name, the keys for it, and, where given, an icon before the name (#443: 导出's formats).
export function MenuItem({ label, shortcut, onSelect, disabled, testId, icon }) {
  const K = useContext(Kind)
  return h(K.Item, { className: 'ui-menu-item', onSelect, disabled, 'data-testid': testId },
    icon && h(Icon, { icon, small: true }), h('span', { className: 'ui-menu-label' }, label), h(Kbd, { shortcut }))
}

// An item that is on or off, shown on its left as the old menus show it: by a switch, its knob to
// the right when on, as their 透明 (#457); or, `mark: 'tick'`, by a tick, its place empty when off,
// as their 偏好 (#458). `lang` marks its words as in that language, where they are not the page's.
const marks = Object.freeze({ switch: [ToggleLeft, ToggleRight], tick: [null, Check] })
export function MenuCheckItem({ label, shortcut, checked, onCheckedChange, onSelect, disabled, testId, mark = 'switch', lang }) {
  const K = useContext(Kind)
  return h(K.CheckboxItem, { className: 'ui-menu-item ui-menu-check', checked, onCheckedChange, onSelect, disabled, 'data-testid': testId },
    h(Icon, { icon: marks[mark][checked ? 1 : 0], small: true }),
    h('span', { className: 'ui-menu-label', lang }, label), h(Kbd, { shortcut }))
}

// An item that opens a menu of its own beside it, overlapping its edge a little.
export function MenuSub({ label, children, disabled, testId }) {
  const K = useContext(Kind), overlap = useContext(Overlap)
  const container = usePortalContainer()
  return h(K.Sub, null,
    h(K.SubTrigger, { className: 'ui-menu-item', disabled, 'data-testid': testId },
      h('span', { className: 'ui-menu-label' }, label), h(Icon, { icon: ChevronRight, small: true })),
    h(K.Portal, { container },
      h(K.SubContent, { className: 'ui-menu', sideOffset: -overlap, alignOffset: -submenuShift, collisionPadding: windowGap }, children)))
}
