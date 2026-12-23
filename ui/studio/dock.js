import { createElement as h, Fragment, useLayoutEffect, useRef, useState } from 'react'
import { useValue } from '@tldraw/state-react'
import {
  Circle,
  Cloud,
  Diamond,
  Eraser,
  Frame,
  Hand,
  Heart,
  Hexagon,
  Highlighter,
  ImageUp,
  MousePointer2,
  MoveUpRight,
  Pencil,
  Slash,
  Square,
  Star,
  StickyNote,
  Triangle,
  Type,
} from 'lucide-react'
import { colorPaint } from '../../renderer/geometry.js'
import { FillNone, FillSolid, Laser } from '../../renderer/icons.js'
import { AiFilm, AiImage, AiPage, AiSlides, Seal } from './icons.js'
import { Button, glyph, useArrows } from './parts.js'
import { words } from './words.js'

const said = words.tool
const shapes = [
  ['rectangle', Square, 'R'],
  ['ellipse', Circle, 'O'],
  ['triangle', Triangle],
  ['diamond', Diamond],
  ['hexagon', Hexagon],
  ['star', Star],
  ['cloud', Cloud],
  ['heart', Heart],
]
const lines = [
  ['arrow', MoveUpRight],
  ['line', Slash, 'L'],
]
const pens = [
  ['draw', Pencil, 'D'],
  ['highlight', Highlighter, '⇧D'],
  ['eraser', Eraser, 'E'],
  ['laser', Laser, 'K'],
]
const hands = [
  ['select', MousePointer2, 'V'],
  ['hand', Hand, 'H'],
]
const made = [
  ['ai-image', AiImage, 'aiImage', 'A'],
  ['ai-draft', AiPage, 'aiPage'],
  ['ai-film', AiFilm, 'aiFilm'],
  ['ai-slides', AiSlides, 'aiSlides'],
]

// The tools, at the foot of the board. A tool with relatives shows the one used last; the others come up
// over it while it is pointed at, or with ↑.
export function Dock({ studio, board }) {
  const { ui } = studio,
    { interaction } = board,
    dock = useRef(null),
    arrows = useArrows('.st-btn:not(:disabled)')
  const { tool, geo } = useValue(
    'tool in hand',
    () => {
      const { toolId, creation } = interaction.state.get()
      return { tool: toolId, geo: creation.geo }
    },
    [interaction],
  )
  const marking = useValue('marking', () => ui.marking.get(), [ui]),
    last = useRef({ hand: 'select', shape: 'rectangle', pen: 'draw' })
  if (hands.some(([id]) => id === tool)) last.current.hand = tool
  if (tool === 'geo' && shapes.some(([id]) => id === geo)) last.current.shape = geo
  if (lines.some(([id]) => id === tool)) last.current.shape = tool
  if (pens.some(([id]) => id === tool)) last.current.pen = tool
  const take = (id, options) => {
    studio.setMarking(false)
    studio.closeQuick({ stay: true })
    if (options) interaction.setCreationOptions(options)
    interaction.setTool(id)
    board.focus()
  }
  const takeShape = id => (lines.some(([one]) => one === id) ? take(id) : take('geo', { geo: id }))
  const shape = [...shapes, ...lines].find(([id]) => id === last.current.shape),
    pen = pens.find(([id]) => id === last.current.pen),
    hand = hands.find(([id]) => id === last.current.hand)
  const out = useDragOut(studio, board),
    shapeOf = id => (lines.some(([one]) => one === id) ? { toolId: id } : { toolId: 'geo', geo: id })
  const single = (id, icon, name, keys) =>
    h(Button, { icon, label: name, keys, size: 'tool', on: !marking && tool === id, onClick: () => take(id), ...out({ toolId: id }) })
  useLayoutEffect(() => {
    // Beside the strip at the bottom left where there is room, else the strip moves above (strip.js).
    const shift = () => {
      const stage = dock.current?.parentElement,
        strip = stage?.querySelector('.st-strip')
      if (!stage) return
      const width = stage.clientWidth,
        own = dock.current.offsetWidth,
        need = strip ? strip.offsetWidth + 12 + 16 : 0,
        left = (width - own) / 2
      const raised = width < own + need + 24
      ui.narrow.set(raised)
      stage.style.setProperty('--st-dock-shift', `${raised ? 0 : Math.max(0, need - left)}px`)
    }
    const watch = new ResizeObserver(shift)
    watch.observe(dock.current)
    watch.observe(dock.current.parentElement)
    shift()
    return () => watch.disconnect()
  }, [])
  return h(
    Fragment,
    null,
    h(Pen, { studio, board }),
    h(
      'div',
      { ref: dock, className: 'st-dock', role: 'toolbar', 'aria-label': said.dock, onKeyDown: arrows },
      h(
        Group,
        { icon: hand[1], name: said[hand[0]], keys: hand[2], on: !marking && ['select', 'hand'].includes(tool), onTake: () => take(hand[0]) },
        shut =>
          hands.map(([id, icon, keys]) =>
            h(Way, {
              key: id,
              icon,
              name: said[id],
              keys,
              on: tool === id && !marking,
              onTake: () => {
                take(id)
                shut()
              },
            }),
          ),
      ),
      h(Button, {
        icon: Seal,
        label: said.mark,
        keys: 'C',
        size: 'tool',
        on: marking,
        'data-tool': 'mark',
        onClick: () => studio.setMarking(!marking),
      }),
      h('i', { className: 'st-line-y' }),
      h(Button, {
        icon: ImageUp,
        label: said.picture,
        keys: '⌘U',
        size: 'tool',
        onClick: () => {
          studio.setMarking(false)
          board.choosePictures()
        },
      }),
      single('frame', Frame, said.frame, 'F'),
      h(
        Group,
        {
          icon: shape[1],
          name: said.shapes[shape[0]] ?? said[shape[0]],
          keys: shape[2],
          on: !marking && ['geo', 'line', 'arrow'].includes(tool),
          onTake: () => takeShape(shape[0]),
          grid: true,
          drag: out(shapeOf(shape[0])),
        },
        shut =>
          [...shapes, ...lines].map(([id, icon, keys]) =>
            h(Button, {
              key: id,
              icon,
              label: said.shapes[id] ?? said[id],
              keys,
              size: 'tool',
              role: 'menuitemradio',
              'aria-checked': last.current.shape === id,
              onClick: () => {
                takeShape(id)
                shut()
              },
              ...out(shapeOf(id), shut),
            }),
          ),
      ),
      h(
        Group,
        { icon: pen[1], name: said[pen[0]], keys: pen[2], on: !marking && pens.some(([id]) => id === tool), onTake: () => take(pen[0]) },
        shut =>
          pens.map(([id, icon, keys]) =>
            h(Way, {
              key: id,
              icon,
              name: said[id],
              keys,
              on: tool === id && !marking,
              onTake: () => {
                take(id)
                shut()
              },
            }),
          ),
      ),
      single('text', Type, said.text, 'T'),
      single('note', StickyNote, said.note, 'N'),
      h('i', { className: 'st-line-y' }),
      made.map(([id, icon, name, keys]) =>
        h(Button, {
          key: id,
          icon,
          label: said[name],
          keys,
          size: 'tool',
          onClick: () => {
            studio.setMarking(false)
            studio.closeQuick({ stay: true })
            void board.makeAi(id)
          },
          ...out({ toolId: id }),
        }),
      ),
    ),
  )
}

// A tool that makes something can be drawn out of the dock onto the board; pressed and let go it is only taken.
function useDragOut(studio, board) {
  const held = useRef(null)
  return (tool, onOut) => ({
    onPointerDown: event => {
      held.current = event.button || event.pointerType === 'touch' ? null : { event: event.nativeEvent, x: event.clientX, y: event.clientY }
    },
    onPointerMove: event => {
      const from = held.current
      if (!from || Math.hypot(event.clientX - from.x, event.clientY - from.y) < 6) return
      held.current = null
      studio.setMarking(false)
      studio.closeQuick({ stay: true })
      onOut?.()
      board.beginToolDrag(from.event, tool)
    },
    onPointerUp: () => {
      held.current = null
    },
    onPointerCancel: () => {
      held.current = null
    },
  })
}
const Way = ({ icon, name, keys, on, onTake }) =>
  h(
    'button',
    { type: 'button', role: 'menuitemradio', 'aria-checked': on, className: 'st-flyout-row st-focus', onClick: onTake },
    glyph(icon),
    name,
    h('span', { className: 'st-keys' }, keys),
  )
function Group({ icon, name, keys, on, onTake, grid, drag, children }) {
  const [open, setOpen] = useState(false),
    timer = useRef(0),
    root = useRef(null),
    byKeys = useRef(false)
  const later = (next, ms) => {
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setOpen(next), ms)
    },
    shut = () => {
      clearTimeout(timer.current)
      setOpen(false)
    }
  useLayoutEffect(() => {
    if (open && byKeys.current) root.current.querySelector('.st-flyout button')?.focus()
    byKeys.current = false
  }, [open])
  const move = event => {
    if (event.key === 'Escape' && open) {
      event.preventDefault()
      event.stopPropagation()
      shut()
      root.current.querySelector('.st-btn').focus()
      return
    }
    if (!open) {
      if (event.key === 'ArrowUp') {
        event.preventDefault()
        byKeys.current = true
        setOpen(true)
      }
      return
    }
    const by = { ArrowDown: grid ? 4 : 1, ArrowUp: grid ? -4 : -1, ...(grid && { ArrowRight: 1, ArrowLeft: -1 }) }[event.key],
      all = [...root.current.querySelectorAll('.st-flyout button')],
      at = all.indexOf(document.activeElement)
    if (!by || at < 0) return
    event.preventDefault()
    event.stopPropagation()
    all[Math.max(0, Math.min(all.length - 1, at + by))].focus()
  }
  return h(
    'div',
    {
      ref: root,
      className: 'st-group',
      onPointerEnter: event => event.pointerType === 'mouse' && later(true, open ? 0 : 140),
      onPointerLeave: () => later(false, 180),
      onKeyDown: move,
      onBlur: event => {
        if (open && !root.current.contains(event.relatedTarget) && !root.current.matches(':hover')) shut()
      },
    },
    h(Button, {
      icon,
      label: name,
      keys,
      tip: false,
      size: 'tool',
      on,
      'aria-haspopup': 'menu',
      'data-open': open || undefined,
      onClick: () => {
        onTake()
        if (!open) later(true, 0)
      },
      ...drag,
    }),
    open &&
      h(
        'div',
        { className: 'st-flyout', role: 'menu', 'aria-label': name },
        h('div', { className: grid ? 'st-flyout-grid' : undefined }, children(shut)),
      ),
  )
}

// The colour and the weight of what the tool in hand will draw.
const palette = ['black', 'grey', 'red', 'orange', 'yellow', 'green', 'blue', 'violet'],
  weights = [
    ['s', 4],
    ['m', 6],
    ['l', 9],
    ['xl', 13],
  ]
const fills = [
  ['none', FillNone],
  ['solid', FillSolid],
]
export const Swatch = ({ color, theme, on, onPick }) =>
  h(
    'button',
    {
      type: 'button',
      role: 'radio',
      'aria-checked': on,
      'aria-label': said.colours[color],
      title: said.colours[color],
      className: 'st-swatch st-focus',
      style: { '--paint': colorPaint({ color }, theme).stroke },
      onClick: onPick,
    },
    h('i'),
  )
export function Swatches({ value, theme, onPick, colours = palette }) {
  return h(
    'div',
    { role: 'radiogroup', 'aria-label': said.colour, style: { display: 'flex' }, onKeyDown: useArrows() },
    colours.map(color => h(Swatch, { key: color, color, theme, on: value === color, onPick: () => onPick(color) })),
  )
}
export function Weights({ value, onPick, names = said.weights }) {
  return h(
    'div',
    { role: 'radiogroup', 'aria-label': said.weight, style: { display: 'flex' }, onKeyDown: useArrows() },
    weights.map(([id, size]) =>
      h(
        Button,
        {
          key: id,
          role: 'radio',
          'aria-checked': value === id,
          label: names[id],
          size: 'small',
          className: 'st-weight',
          on: value === id,
          onClick: () => onPick(id),
        },
        h('i', { style: { width: size, height: size } }),
      ),
    ),
  )
}
function Pen({ studio, board }) {
  const { interaction } = board,
    shown = useValue(
      'style of the tool',
      () => {
        const { toolId, theme } = interaction.state.get()
        if (studio.ui.marking.get() || !['draw', 'highlight', 'geo', 'line', 'arrow', 'note', 'text'].includes(toolId)) return null
        const { next, toolKeys } = interaction.getStyles()
        return JSON.stringify({ toolId, theme, color: next.color, size: next.size, fill: next.fill, keys: toolKeys })
      },
      [interaction, studio],
    )
  if (!shown) return null
  const { toolId, theme, color, size, fill } = JSON.parse(shown)
  return h(
    'div',
    { className: 'st-pen', role: 'group', 'aria-label': said.colour },
    h(Swatches, { value: color, theme, onPick: one => interaction.setNextStyles({ color: one }) }),
    h('i', { className: 'st-line-y' }),
    h(Weights, {
      value: size,
      names: ['text', 'note'].includes(toolId) ? words.bar.sizes : said.weights,
      onPick: one => interaction.setNextStyles({ size: one }),
    }),
    toolId === 'geo' &&
      h(
        Fragment,
        null,
        h('i', { className: 'st-line-y' }),
        fills.map(([id, icon]) =>
          h(Button, { key: id, icon, label: said.fills[id], size: 'small', on: fill === id, onClick: () => interaction.setNextStyles({ fill: id }) }),
        ),
      ),
  )
}
