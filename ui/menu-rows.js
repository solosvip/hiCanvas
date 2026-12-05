import { createElement as h } from 'react'
import { useValue } from '@tldraw/state-react'
import { canvasShortcutFor } from '../engine/index.js'
import { MenuCheckItem, MenuGroup, MenuItem, MenuSub } from './kit/index.js'
import { uiText } from './text.js'

const words = uiText.actions

// The rows the main menu and the right-click menu are made of (#457, #440), each under the old
// app's test id with the menu's own `prefix` ('main-menu' or 'context-menu'): `row` runs what it
// does once the menu has closed (`afterClose.later`, row-button.js), greyed while `lit` is false;
// `action` is an action's row, by its name and its keys; `sub` opens a menu of its own beside it;
// `formats` is 复制为's or 导出为's menu: SVG, PNG, then 透明, which stays as chosen for all of them
// and leaves the menu open, at least ui-menu-group-wide across where `wide` (the main menu's two
// that download, as the old ones).
export function useMenuRows({ prefix, interaction, afterClose, onError }) {
  // On or off, or null with no output to switch.
  const background = useValue(`${prefix} background`, () => interaction.getOutputBackground(), [interaction])
  const row = (id, label, shortcut, act, lit = true) => h(MenuItem, {
    key: id, testId: `${prefix}.${id}`, label, shortcut, disabled: !lit, onSelect: () => afterClose.later(act),
  })
  const action = (id, lit, label = words[id]) => row(id, label, canvasShortcutFor(`action-${id}`), () => interaction.runAction(id), lit)
  const sub = (name, label, ...groups) => h(MenuSub, { key: name, label, testId: `${prefix}-sub.${name}-button` }, ...groups)
  const formats = (name, label, wide = false) => sub(name, label,
    h(MenuGroup, { wide }, ['svg', 'png'].map(format => row(`${name}-${format}`, format.toUpperCase(),
      canvasShortcutFor(`action-${name}-${format}`), () => interaction.runAction(`${name}-${format}`)))),
    h(MenuGroup, { wide }, h(MenuCheckItem, {
      label: uiText.mainMenu.transparent, checked: background === false, disabled: background == null, onSelect: event => event.preventDefault(),
      onCheckedChange: on => { try { interaction.setOutputBackground(!on) } catch (error) { onError(error) } },
    })))
  return { row, action, sub, formats }
}
