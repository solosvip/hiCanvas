import { createElement as h } from 'react'
import { DropdownMenu } from 'radix-ui'
import { Check } from 'lucide-react'
import { MenuSub } from '../kit/index.js'
import { glyph } from './parts.js'

// A row of one of the studio's menus: an icon or a small picture, its name with a line under it, then its keys, or a
// tick where it says whether something is so (`ticked`). One that `stays` leaves the menu open.
export function Row({ icon, picture, label, note, keys, ticked, onPick, danger, stays, className, ...rest }) {
  const says = ticked !== undefined
  return h(says ? DropdownMenu.CheckboxItem : DropdownMenu.Item, {
    ...rest, ...(says && { checked: ticked }), className: className ? `ui-menu-item ${className}` : 'ui-menu-item', 'data-danger': danger || undefined,
    onSelect: event => {
      if (stays) event.preventDefault()
      onPick()
    },
  },
  icon && glyph(icon, 16), picture,
  h('span', { className: 'ui-menu-label' }, label, note && h('small', null, note)),
  ticked ? glyph(Check, 16, { className: 'st-tick' }) : keys && h('span', { className: 'st-keys' }, keys))
}
export const Rows = ({ title, children }) => h('div', { className: 'ui-menu-group', role: 'group', 'aria-label': title },
  title && h('div', { className: 'st-menu-title' }, title), children)
export const SubMenu = ({ icon, label, testId, children }) =>
  h(MenuSub, { testId, label: h('span', { className: 'st-sub' }, glyph(icon, 16), label) }, children)
