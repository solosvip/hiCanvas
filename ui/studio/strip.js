import { createElement as h, Fragment, useEffect, useRef } from 'react'
import { react } from '@tldraw/state'
import { useValue } from '@tldraw/state-react'
import { DropdownMenu } from 'radix-ui'
import { Map as MapIcon } from 'lucide-react'
import { canvasShortcutFor } from '../../engine/index.js'
import { Menu } from '../kit/index.js'
import { useRemembered } from '../remembered.js'
import { viewRows, zoomPercent } from '../view-rows.js'
import { useStudioText } from './language.js'
import { Button, caret, keyText } from './parts.js'

// Zooming in and out keeps the menu open, to go on.
const stays = new Set(['zoom-in', 'zoom-out'])

// What concerns the whole view, at the bottom left: the small map and the zoom. The map is open or
// not as last left, here or in the default interface.
export function Strip({ interaction, navigate, attachMinimap, raised, onError }) {
  const text = useStudioText()
  const [folded, setFolded] = useRemembered('minimap', true)
  return h(Fragment, null,
    !folded && h(Minimap, { interaction, attachMinimap, raised, label: text.map, onError }),
    h('div', { className: 'st-strip st-glass', 'data-raised': raised || undefined, role: 'group', 'aria-label': text.zoom },
      h(Button, {
        icon: MapIcon, label: text.minimap, size: 'small', quiet: true, on: !folded, 'data-testid': 'minimap.toggle-button',
        onClick: () => setFolded(!folded),
      }),
      h(Zoom, { interaction, navigate, onError })))
}

function Zoom({ interaction, navigate, onError }) {
  const text = useStudioText()
  const percentage = useValue('studio zoom', () => zoomPercent(interaction.state.get().camera.z), [interaction])
  const go = action => { try { navigate(action) } catch (error) { onError(error) } }
  // It takes the room of the longest it can say, so that the strip and the dock beside it stay put.
  const said = (words, hidden) => h('span', { 'aria-hidden': hidden }, words, caret())
  return h(Menu, {
    side: 'top', align: 'start', modal: false,
    trigger: h(Button, {
      // Its hint says what it is; its name says what it is at as well.
      label: text.zoom, 'aria-label': text.zoomAt(percentage), size: 'small', className: 'st-zoom', 'data-testid': 'minimap.zoom-menu-button',
      onDoubleClick: () => go('reset-zoom'),
    }, h('span', { className: 'st-zoom-room' }, said(percentage), said('100%', true))),
  }, h(ZoomRows, { interaction, go }))
}

// Drawn only while the menu is open, each row greyed where it would do nothing.
function ZoomRows({ interaction, go }) {
  const text = useStudioText()
  const possible = new Set(useValue('studio zoom possible',
    () => viewRows.filter(([action]) => interaction.canNavigate(action)).map(([action]) => action).join(' '), [interaction]).split(' '))
  const row = ([action, id]) => h(DropdownMenu.Item, {
    key: action, className: 'ui-menu-item', disabled: !possible.has(action), 'data-testid': `zoom-menu.${id}`,
    onSelect: event => { if (stays.has(action)) event.preventDefault(); go(action) },
  }, h('span', { className: 'ui-menu-label' }, text.zoomRows[action]),
  h('span', { className: 'st-keys' }, keyText(canvasShortcutFor({ navigate: action }))))
  const rows = list => h('div', { className: 'ui-menu-group', role: 'group' }, list.map(row))
  return h(Fragment, null, rows(viewRows.filter(([action]) => stays.has(action))), rows(viewRows.filter(([action]) => !stays.has(action))))
}

// Where the minimap is drawn (the host's, which takes its input); it follows the editor while it shows.
function Minimap({ interaction, attachMinimap, raised, label, onError }) {
  const place = useRef(null)
  useEffect(() => {
    let view
    try { view = attachMinimap(place.current) } catch (error) { onError(error); return undefined }
    const stop = react('studio minimap', () => {
      const state = interaction.state.get()
      try { view.update(state) } catch (error) { onError(error) }
    })
    return () => {
      stop()
      try { view.unmount() } catch (error) { onError(error) }
    }
  }, [interaction, attachMinimap])
  return h('div', {
    ref: place, className: 'st-map', 'data-raised': raised || undefined, 'data-canvas-input-owner': 'canvas', role: 'group', 'aria-label': label,
  })
}
