import { createElement as h, Fragment, useCallback, useState } from 'react'
import { react } from '@tldraw/state'
import { useValue } from '@tldraw/state-react'
import { ChevronDown, Layers, Map, Search } from 'lucide-react'
import { Menu, Popover } from '../kit/index.js'
import { Button, Place, Row, Rows } from './parts.js'
import { words } from './words.js'

const said = words.strip
const papers = { light: ['white', 'warm', 'mist', 'sage', 'rose'], dark: ['ink', 'night', 'pine', 'clay', 'plum'] }
export const paperColour = Object.freeze({
  white: '#ffffff',
  warm: '#f6f0e4',
  mist: '#e6edf5',
  sage: '#e4eee7',
  rose: '#f4e8ec',
  ink: '#0c0e11',
  night: '#131b2c',
  pine: '#12211c',
  clay: '#2a1c18',
  plum: '#241a2b',
})
// The colours go with the theme: one chosen for the other is left waiting.
export const paperIn = (theme, id) => (papers[theme].includes(id) ? id : null)

// What concerns the whole view, at the bottom left: the board's colour, its layers, the small map, the zoom.
export function Strip({ studio, board }) {
  const { ui } = studio,
    { interaction } = board
  const raised = useValue('strip raised', () => ui.narrow.get(), [ui]),
    layers = useValue('layers open', () => ui.layers.get(), [ui]),
    map = useValue('map open', () => ui.map.get(), [ui])
  const zoom = useValue('zoom', () => Math.round(interaction.state.get().camera.z * 100), [interaction]),
    chosen = useValue('some chosen', () => interaction.state.get().selectedIds.length > 0, [interaction])
  const attach = useCallback(
      place => {
        const map = board.attachMinimap(place),
          stop = react('studio small map', () => map.update(interaction.state.get()))
        return {
          unmount() {
            stop()
            map.unmount()
          },
        }
      },
      [board],
    ),
    go = action => () => board.navigate(action)
  const search = () => {
    ui.layers.set(true)
    ui.tab.set('layers')
    ui.finding.set(Date.now())
  }
  return h(
    Fragment,
    null,
    map && h(Place, { className: 'st-map', 'data-raised': raised || undefined, 'data-canvas-input-owner': 'canvas', 'aria-label': said.map, attach }),
    h(
      'div',
      { className: 'st-strip st-glass', 'data-raised': raised || undefined, role: 'group', 'aria-label': said.zoom },
      h(Papers, { board }),
      h(Button, {
        icon: Layers,
        label: said.layers,
        keys: '⌥L',
        size: 'small',
        quiet: true,
        on: layers,
        onClick: () => {
          ui.tab.set('layers')
          ui.layers.turn()
        },
      }),
      h(Button, { icon: Search, label: said.search, keys: '⌘F', size: 'small', quiet: true, onClick: search }),
      h(Button, { icon: Map, label: said.map, size: 'small', quiet: true, on: map, onClick: () => ui.map.turn() }),
      h(
        Menu,
        {
          trigger: h(
            Button,
            { label: said.zoom, size: 'small', className: 'st-zoom' },
            `${zoom}%`,
            h(ChevronDown, { className: 'st-caret', size: 13, strokeWidth: 2.4 }),
          ),
          side: 'top',
          align: 'start',
        },
        h(
          Rows,
          null,
          h(Row, { label: words.menu.zoomIn, keys: '⌘+', stays: true, onPick: go('zoom-in') }),
          h(Row, { label: words.menu.zoomOut, keys: '⌘−', stays: true, onPick: go('zoom-out') }),
        ),
        h(
          Rows,
          null,
          h(Row, { label: words.menu.reset, keys: '⇧0', onPick: go('reset-zoom') }),
          h(Row, { label: words.menu.fit, keys: '⇧1', onPick: go('fit-all') }),
          h(Row, { label: words.menu.fitChosen, keys: '⇧2', disabled: !chosen, onPick: go('fit-selection') }),
        ),
      ),
    ),
  )
}

function Papers({ board }) {
  const [open, setOpen] = useState(false),
    theme = useValue('theme', () => board.theme(), [board]),
    now = useValue('board colour', () => paperIn(board.theme(), board.background.get()), [board])
  const one = id =>
    h(
      'button',
      {
        key: id ?? 'none',
        type: 'button',
        role: 'radio',
        'aria-checked': now === id,
        'aria-label': said.papers[id ?? 'none'],
        title: said.papers[id ?? 'none'],
        className: 'st-swatch st-focus',
        style: { '--paint': id ? paperColour[id] : 'var(--st-paper)' },
        onClick: () => board.background.set(id),
      },
      h('i'),
    )
  return h(
    Popover,
    {
      trigger: h(
        Button,
        { label: said.background, size: 'small', quiet: true },
        h('i', { className: 'st-dot', style: { '--paint': now ? paperColour[now] : undefined } }),
      ),
      open,
      onOpenChange: setOpen,
      side: 'top',
      align: 'start',
      className: 'st-colours',
    },
    h('div', { className: 'st-mute' }, said.background),
    h('div', { className: 'st-colour-grid', role: 'radiogroup', 'aria-label': said.background }, [null, ...papers[theme]].map(one)),
  )
}
