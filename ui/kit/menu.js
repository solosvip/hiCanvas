import { createContext, createElement as h, useContext } from 'react'
import { ContextMenu as ContextPrimitive, DropdownMenu } from 'radix-ui'
import { Check, ChevronRight, ToggleLeft, ToggleRight } from 'lucide-react'
import { Icon } from './icon.js'
import { Kbd } from './kbd.js'
import { usePortalContainer } from './portal.js'
import { menuOffset, submenuOverlap, submenuShift, windowGap } from './tokens.js'

// Menus as the old interface draws them (#437): the same items in a menu opened from a button
// and in the right-click menu, so the items ask which kind they are in.
const Kind = createContext(DropdownMenu)

function content(Primitive, { className, children, ...props }) {
  const container = usePortalContainer()
  return h(Primitive.Portal, { container },
    h(Primitive.Content, { collisionPadding: windowGap, ...props, className: className ? `ui-menu ${className}` : 'ui-menu' }, children))
}

// Opened from `trigger` (one element), below it and aligned to its start by default.
export function Menu({ trigger, children, open, onOpenChange, modal, ...props }) {
  return h(Kind.Provider, { value: DropdownMenu },
    h(DropdownMenu.Root, { open, onOpenChange, modal },
      h(DropdownMenu.Trigger, { asChild: true }, trigger),
      content(DropdownMenu, { side: 'bottom', align: 'start', sideOffset: menuOffset, ...props, children })))
}

// Opened where `target` (one element) is right-clicked or pressed long.
export function ContextMenu({ target, children, onOpenChange, ...props }) {
  return h(Kind.Provider, { value: ContextPrimitive },
    h(ContextPrimitive.Root, { onOpenChange },
      h(ContextPrimitive.Trigger, { asChild: true }, target),
      content(ContextPrimitive, { ...props, children })))
}

// A group of rows between lines; a wide one at least ui-menu-group-wide across, as the old export
// menus' (#457).
export function MenuGroup({ children, wide = false }) {
  const K = useContext(Kind)
  return h(K.Group, { className: wide ? 'ui-menu-group ui-menu-group-wide' : 'ui-menu-group' }, children)
}

export function MenuItem({ label, shortcut, onSelect, disabled, testId }) {
  const K = useContext(Kind)
  return h(K.Item, { className: 'ui-menu-item', onSelect, disabled, 'data-testid': testId },
    h('span', { className: 'ui-menu-label' }, label), h(Kbd, { shortcut }))
}

// An item that is on or off, shown on its left as the old menus show it: by a switch, its knob to
// the right when on, as their 透明 (#457); or, `mark: 'tick'`, by a tick, its place empty when off,
// as their 偏好 (#458).
const marks = Object.freeze({ switch: [ToggleLeft, ToggleRight], tick: [null, Check] })
export function MenuCheckItem({ label, shortcut, checked, onCheckedChange, onSelect, disabled, testId, mark = 'switch' }) {
  const K = useContext(Kind)
  return h(K.CheckboxItem, { className: 'ui-menu-item ui-menu-check', checked, onCheckedChange, onSelect, disabled, 'data-testid': testId },
    h(Icon, { icon: marks[mark][checked ? 1 : 0], small: true }),
    h('span', { className: 'ui-menu-label' }, label), h(Kbd, { shortcut }))
}

// An item that opens a menu of its own beside it, overlapping its edge a little.
export function MenuSub({ label, children, disabled, testId }) {
  const K = useContext(Kind)
  const container = usePortalContainer()
  return h(K.Sub, null,
    h(K.SubTrigger, { className: 'ui-menu-item', disabled, 'data-testid': testId },
      h('span', { className: 'ui-menu-label' }, label), h(Icon, { icon: ChevronRight, small: true })),
    h(K.Portal, { container },
      h(K.SubContent, { className: 'ui-menu', sideOffset: -submenuOverlap, alignOffset: -submenuShift, collisionPadding: windowGap }, children)))
}
