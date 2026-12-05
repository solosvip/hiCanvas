import { createElement as h, useEffect, useRef, useState } from 'react'
import { Toolbar as T } from 'radix-ui'
import { react } from '@tldraw/state'
import { useValue } from '@tldraw/state-react'
import { ChevronLeft, ChevronRight, Minus, Plus } from 'lucide-react'
import { canvasShortcutFor } from '../engine/index.js'
import { IconButton, Menu, MenuItem } from './kit/index.js'
import { minimapBreakpoint, zoomMenuOffset } from './kit/tokens.js'
import { uiText } from './text.js'

const text = uiText.navigation
// The old app's test ids, which the new one keeps, so that the same steps find the same parts.
const menuRows = Object.freeze([
  ['zoom-in', 'zoom-menu.zoom-in'], ['zoom-out', 'zoom-menu.zoom-out'], ['reset-zoom', 'zoom-menu.zoom-to-100'],
  ['fit-all', 'zoom-menu.zoom-to-fit'], ['fit-selection', 'zoom-menu.zoom-to-selection'],
])
export const zoomPercent = z => `${Math.round(z * 100)}%`

// The navigation at the bottom left (#442), as the old one: the zoom as a percentage, its menu
// above it (the moves of the view, with their keys, greyed where they would do nothing), a
// double click on it back to 100%, and the minimap's button; the minimap opened, with buttons to
// zoom out and in either side of the percentage, and the minimap under them (`attachMinimap`,
// the host's, draws it into its place and takes its input). A window 840 wide or less shows the
// percentage alone. The view moves through `navigate`, the host's, which keeps its clock.
export function Navigation({ interaction, navigate, attachMinimap, width, onError }) {
  const zoom = useValue('navigation zoom', () => interaction.state.get().camera.z, [interaction])
  // As one string, so that the panel draws again only when one of them changes.
  const possible = useValue('navigation possible', () => menuRows.filter(([action]) => interaction.canNavigate(action)).map(([action]) => action).join(' '),
    [interaction])
  const [wanted, setWanted] = useState(false)
  const wide = width > minimapBreakpoint, open = wide && wanted
  const run = action => { try { navigate(action) } catch (error) { onError(error) } }
  // Hints open below, as the old ones do, so above while the panel sits at the window's foot.
  const button = (id, props) => h(T.Button, { asChild: true, key: id }, h(IconButton, { ...props, 'data-testid': id }))
  const step = (action, icon) => button(`minimap.${action}`, { icon, label: text.actions[action], shortcut: canvasShortcutFor({ navigate: action }),
    onClick: () => run(action) })
  const percentage = zoomPercent(zoom)
  const zoomMenu = h(Menu, {
    key: 'zoom', side: 'top', align: 'start', sideOffset: zoomMenuOffset, modal: false,
    trigger: button('minimap.zoom-menu-button', {
      label: `${text.zoom} — ${percentage}`, className: 'ui-zoom-button', onDoubleClick: () => run('reset-zoom'),
      children: h('span', { className: 'ui-button-label' }, percentage),
    }),
  }, menuRows.map(([action, testId]) => h(MenuItem, {
    key: action, label: text.actions[action], shortcut: canvasShortcutFor({ navigate: action }), testId,
    disabled: !possible.split(' ').includes(action), onSelect: () => run(action),
  })))
  const toggle = button('minimap.toggle-button', { icon: open ? ChevronLeft : ChevronRight, label: text.minimap, onClick: () => setWanted(!wanted) })
  return h('div', { className: 'ui-navigation' },
    h(T.Root, { className: 'ui-navigation-row', 'aria-label': text.name },
      open && step('zoom-out', Minus), zoomMenu, open && step('zoom-in', Plus), wide && toggle),
    open && h(MinimapPlace, { interaction, attachMinimap, onError }))
}

// Where the minimap is drawn; it follows the editor's state while it shows. Like the old one it
// is found by its test id and kept out of the Tab order, taking the keys once clicked.
function MinimapPlace({ interaction, attachMinimap, onError }) {
  const place = useRef(null)
  useEffect(() => {
    let view
    try { view = attachMinimap(place.current) } catch (error) { onError(error); return undefined }
    view.element.dataset.testid = 'minimap.canvas'
    view.element.tabIndex = -1
    const stop = react('navigation minimap', () => {
      const state = interaction.state.get()
      try { view.update(state) } catch (error) { onError(error) }
    })
    return () => {
      stop()
      try { view.unmount() } catch (error) { onError(error) }
    }
  }, [interaction, attachMinimap])
  return h('div', { className: 'ui-minimap', ref: place })
}
