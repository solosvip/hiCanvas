import { createElement as h, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useValue } from '@tldraw/state-react'
import {
  Circle, Cloud, Diamond, Eraser, Frame, Hand, Heart, Hexagon, Highlighter, ImageUp, MousePointer2, MoveUpRight, Pencil, Slash, Square, Star,
  StickyNote, Triangle, Type,
} from 'lucide-react'
import { canvasShortcutFor, creationToolIds } from '../../engine/index.js'
import { AiFilm, AiImage, AiPage, AiSlides, Laser } from '../../renderer/icons.js'
import { allowedItems, currentItemId, toolbarItems } from '../toolbar-items.js'
import { dockOrder, dockPlace, groups, numberedIds, shownMembers } from './dock-model.js'
import { useStudioText } from './language.js'
import { Button, glyph, keyText, useRow } from './parts.js'

// The tools' drawings here; their keys, and what each hands the editor, are the default toolbar's.
const icons = Object.freeze({
  select: MousePointer2, hand: Hand, asset: ImageUp, frame: Frame, rectangle: Square, ellipse: Circle, triangle: Triangle, diamond: Diamond,
  hexagon: Hexagon, star: Star, cloud: Cloud, heart: Heart, arrow: MoveUpRight, line: Slash, draw: Pencil, highlight: Highlighter,
  eraser: Eraser, laser: Laser, text: Type, note: StickyNote,
  'ai-image': AiImage, 'ai-draft': AiPage, 'ai-film': AiFilm, 'ai-slides': AiSlides,
})
const byId = new Map(toolbarItems.filter(item => !item.separator).map(item => [item.id, item]))
const keysOf = id => keyText(canvasShortcutFor(byId.get(id).button))
// How long the pointer rests on a group before what more it has comes up, and how long it may be
// away before that goes; how far a press moves before it draws the tool out onto the board.
const rests = 140, leaves = 180, drawnOut = 6

// The tools at the foot of the board. A group's button shows the one in hand last; the others come up
// over it while it is pointed at, or with ↑.
export function Dock({ interaction, beginToolDrag, onRaised, onError }) {
  const text = useStudioText()
  const dock = useRef(null), row = useRow(dock), last = useRef(null)
  // As one string, so that the dock draws again only when another tool is in hand.
  const current = useValue('studio tool in hand', () => currentItemId(interaction.state.get()), [interaction])
  const allowed = new Set(allowedItems(toolbarItems, interaction.tools).map(item => item.id))
  const shown = shownMembers(last.current, current)
  last.current = shown
  const run = action => { try { Promise.resolve(action()).catch(onError) } catch (error) { onError(error) } }
  const take = id => run(() => interaction.pressToolbarButton(byId.get(id).button))
  const out = useDragOut(beginToolDrag, run)

  const numbered = JSON.stringify(numberedIds(shown).filter(id => allowed.has(id)).map(id => byId.get(id).button))
  useEffect(() => { run(() => interaction.numberToolbarButtons(JSON.parse(numbered))) }, [interaction, numbered])
  useEffect(() => () => { try { interaction.numberToolbarButtons([]) } catch { /* 编辑器已先关闭。 */ } }, [interaction])
  useStanding(dock, onRaised)

  const single = id => allowed.has(id) && h(Button, {
    key: id, icon: icons[id], label: text.tools[id], keys: keysOf(id), size: 'tool', 'data-testid': `tools.${id}`,
    // Choosing pictures is not a tool that stays in hand.
    ...(id !== 'asset' && { on: current === id }), onClick: () => take(id), ...out(byId.get(id).button),
  })
  const way = shut => id => h('button', {
    key: id, type: 'button', role: 'menuitemradio', 'aria-checked': current === id, className: 'st-flyout-row st-focus',
    'data-testid': `tools.more.${id}`, onClick: () => { take(id); shut() },
  }, glyph(icons[id]), text.tools[id], h('span', { className: 'st-keys' }, keysOf(id)))
  const cell = (inHand, shut) => id => h(Button, {
    key: id, icon: icons[id], label: text.tools[id], keys: keysOf(id), size: 'tool', role: 'menuitemradio', 'aria-checked': inHand === id,
    'data-testid': `tools.more.${id}`, onClick: () => { take(id); shut() }, ...out(byId.get(id).button, shut),
  })
  const group = name => {
    const members = groups[name].filter(id => allowed.has(id)), face = shown[name]
    if (!allowed.has(face)) return null
    const grid = name === 'shape'
    return h(Group, {
      key: name, name, face, icon: icons[face], label: text.tools[face], keys: keysOf(face), on: members.includes(current), grid,
      onTake: () => take(face), drag: out(byId.get(face).button),
    }, shut => members.map(grid ? cell(face, shut) : way(shut)))
  }
  return h('div', { ...row, className: 'st-dock', role: 'toolbar', 'aria-label': text.dock },
    dockOrder.map(part => part.line ? h('i', { key: part.line, className: 'st-line-y' }) : part.group ? group(part.group) : single(part.item)))
}

// A tool that makes something can be drawn out of the dock onto the board; pressed and let go it is only taken.
function useDragOut(beginToolDrag, run) {
  const held = useRef(null)
  const drop = () => { held.current = null }
  return (button, onOut) => !creationToolIds.includes(button.toolId) ? {} : {
    onPointerDown: event => {
      if (event.button || event.pointerType === 'touch') return
      held.current = { event: event.nativeEvent, x: event.clientX, y: event.clientY }
      // A quick pull leaves the button before it has moved far enough to tell.
      event.currentTarget.setPointerCapture?.(event.pointerId)
    },
    onPointerMove: event => {
      const from = held.current
      if (!from || Math.hypot(event.clientX - from.x, event.clientY - from.y) < drawnOut) return
      drop()
      onOut?.()
      run(() => beginToolDrag(from.event, button))
    },
    onPointerUp: drop,
    onPointerCancel: drop,
  }
}

function Group({ name, face, icon, label, keys, on, grid, onTake, drag, children }) {
  const [open, setOpen] = useState(false), [keyed, setKeyed] = useState(false)
  const timer = useRef(0), root = useRef(null)
  const later = (next, ms) => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => { setOpen(next); if (!next) setKeyed(false) }, ms)
  }
  const shut = () => { clearTimeout(timer.current); setOpen(false); setKeyed(false) }
  useEffect(() => () => clearTimeout(timer.current), [])
  useLayoutEffect(() => {
    if (open && keyed) root.current.querySelector('.st-flyout button')?.focus()
  }, [open, keyed])
  const onKeyDown = event => {
    if (event.key === 'Escape' && open) {
      event.preventDefault()
      event.stopPropagation()
      shut()
      root.current.querySelector('button').focus()
      return
    }
    if (!open) {
      if (event.key !== 'ArrowUp') return
      event.preventDefault()
      setKeyed(true)
      setOpen(true)
      return
    }
    const by = { ArrowDown: grid ? 4 : 1, ArrowUp: grid ? -4 : -1, ...(grid && { ArrowRight: 1, ArrowLeft: -1 }) }[event.key]
    const all = [...root.current.querySelectorAll('.st-flyout button')], at = all.indexOf(root.current.ownerDocument.activeElement)
    if (!by || at < 0) return
    event.preventDefault()
    event.stopPropagation()
    all[Math.max(0, Math.min(all.length - 1, at + by))].focus()
  }
  return h('div', {
    ref: root, className: 'st-group', 'data-group': name,
    onPointerEnter: event => { if (event.pointerType === 'mouse') later(true, open ? 0 : rests) },
    onPointerLeave: () => later(false, leaves),
    onKeyDown,
    onBlur: event => { if (open && !root.current.contains(event.relatedTarget) && !root.current.matches(':hover')) shut() },
  },
    h(Button, {
      icon, label, keys, tip: false, size: 'tool', on, 'data-testid': `tools.${face}`, 'aria-haspopup': 'menu',
      // Opened by the keys it has them; opened by the pointer resting on it, the board keeps them.
      'aria-expanded': open && keyed, 'data-open': open || undefined,
      onClick: () => { onTake(); if (!open) later(true, 0) }, ...drag,
    }),
    open && h('div', { className: 'st-flyout', role: 'menu', 'aria-label': label },
      h('div', { className: grid ? 'st-flyout-grid' : undefined }, children(shut))))
}

// Where the dock stands (dockPlace), told again as the window, the dock or the strip changes width.
function useStanding(dock, onRaised) {
  useLayoutEffect(() => {
    const own = dock.current, stage = own?.parentElement
    if (!stage) return undefined
    const view = own.ownerDocument.defaultView, strip = stage.querySelector('.st-strip')
    const place = () => {
      const edge = Number.parseFloat(view.getComputedStyle(stage).getPropertyValue('--spacing-ui-studio-edge')) || 0
      const { raised, shift } = dockPlace({ width: stage.clientWidth, dock: own.offsetWidth, strip: strip?.offsetWidth ?? 0, edge })
      stage.style.setProperty('--st-dock-shift', `${shift}px`)
      onRaised(raised, shift)
    }
    const watch = new view.ResizeObserver(place)
    for (const element of [own, stage, strip]) if (element) watch.observe(element)
    place()
    return () => watch.disconnect()
  }, [dock, onRaised])
}
