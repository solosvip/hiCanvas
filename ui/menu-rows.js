import { createElement as h } from 'react'
import { useValue } from '@tldraw/state-react'
import { canvasShortcutFor } from '../engine/index.js'
import { MenuCheckItem, MenuGroup, MenuItem, MenuSub } from './kit/index.js'
import { useUiText } from './language.js'

// What an embed or a bookmark turns into, by the row's test id.
const conversions = Object.freeze([['convert-to-bookmark', 'bookmark'], ['convert-to-embed', 'embed']])
// The actions whose rows fit only some chosen objects (#549): 自动大小 for one text of fixed width,
// the frame's two.
const chosenActions = Object.freeze(['auto-size', 'fit-frame', 'remove-frame'])

// Which of the rows that fit only some chosen objects the editing layer offers now, by name: the
// actions above, and what the chosen embed or bookmark can be turned into ('bookmark', 'embed').
export const chosenRowsFor = interaction => [
  ...chosenActions.filter(id => interaction.canRunAction(id)),
  ...conversions.filter(([, to]) => interaction.embed({ type: 'conversion-intent', to })).map(([, to]) => to),
]

// The rows the main menu and the right-click menu are made of (#457, #440), each under the old
// app's test id with the menu's own `prefix` ('main-menu' or 'context-menu'): `row` runs what it
// does once the menu has closed (`afterClose.later`, after-close.js), greyed while `lit` is false;
// `action` is an action's row, by its name and its keys; `sub` opens a menu of its own beside it;
// `formats` is 复制为's or 导出为's menu: SVG, PNG, then 透明, which stays as chosen for all of them
// and leaves the menu open, at least ui-menu-group-wide across where `wide` (the main menu's two
// that download, as the old ones); `chosenRows` has the rows that fit only some chosen objects, by
// the names chosenRowsFor gives, each menu putting them in the old one's order.
export function useMenuRows({ prefix, interaction, afterClose, onError }) {
  const all = useUiText()
  const words = all.actions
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
      label: all.mainMenu.transparent, checked: background === false, disabled: background == null, onSelect: event => event.preventDefault(),
      onCheckedChange: on => { try { interaction.setOutputBackground(!on) } catch (error) { onError(error) } },
    })))
  const convert = (id, to) => row(id, words[`to-${to}`], null, () => {
    const intent = interaction.embed({ type: 'conversion-intent', to })
    return intent && interaction.embed(intent)
  })
  const chosenRows = {
    'auto-size': () => row('toggle-auto-size', words['auto-size'], null, () => interaction.runAction('auto-size')),
    'fit-frame': () => row('fit-frame-to-content', words['fit-frame'], null, () => interaction.runAction('fit-frame')),
    'remove-frame': () => action('remove-frame', true),
    ...Object.fromEntries(conversions.map(([id, to]) => [to, () => convert(id, to)])),
  }
  return { row, action, sub, formats, chosenRows }
}
