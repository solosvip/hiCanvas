import { createElement as h, Fragment, useEffect, useRef } from 'react'
import { useValue } from '@tldraw/state-react'
import { words } from './words.js'

const said = words.mark
// The marks where they lie on the board: seals that keep their size, pressed on with a small stamp; the
// outline of what one is on; and the pill that leads on to the quick edit.
export function Marks({ studio, board }) {
  const { ui, marks } = studio,
    { interaction } = board
  const list = useValue('marks', () => marks.list.get(), [marks]),
    camera = useValue('camera', () => interaction.state.get().camera, [interaction])
  const active = useValue('active mark', () => ui.active.get(), [ui]),
    lit = useValue('lit mark', () => ui.lit.get(), [ui]),
    past = useValue('past mark', () => ui.past.get(), [ui])
  const quick = useValue('quick', () => ui.quick.get(), [ui]),
    calm = useValue('board at rest', () => ['idle', 'pointing', 'panning'].includes(interaction.state.get().mode), [interaction])
  const shown = calm ? list.filter(one => !quick || one.shapeId === quick.shapeId) : []
  return h(
    'div',
    { className: 'st-marks', 'data-zoom': camera.z },
    h(Region, { studio, board }),
    shown.map(one => h(Pin, { key: one.id, mark: one, studio, board, lit: lit === one.id, active: active === one.id && !quick })),
    past && board.picture(past.shapeId) && h(Pin, { key: `past ${past.id}`, mark: past, studio, board, lit: true, past: true }),
  )
}

function Pin({ mark, studio, board, lit, active, past }) {
  const { ui, marks } = studio,
    seal = useRef(null),
    held = useRef(null)
  // Gone from under the pointer (undone, sent) it is not left by it: what it had lit goes with it.
  useEffect(
    () => () => {
      if (ui.lit.get() !== mark.id) return
      ui.lit.set(null)
      ui.region.set(null)
    },
    [ui, mark.id],
  )
  const at = mark.loose ? board.onScreen(mark.loose) : board.toScreen(mark.shapeId, mark)
  if (!at) return null
  const flip = at.x > board.interaction.state.get().viewport.w - 170
  const point = event => {
    const box = board.canvas.getBoundingClientRect()
    return { x: event.clientX - box.left, y: event.clientY - box.top }
  }
  const press = event => {
    if (event.button) return
    event.preventDefault()
    event.stopPropagation()
    held.current = { x: event.clientX, y: event.clientY, moved: false }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const move = event => {
    if (!held.current || (mark.name === null && !held.current.moved)) return
    if (!held.current.moved && Math.hypot(event.clientX - held.current.x, event.clientY - held.current.y) < 4) return
    // Esc put it back while it was being moved: the rest of the drag is nothing.
    if (held.current.moved && !marks.moving.get()) {
      held.current = null
      return
    }
    held.current.moved = true
    marks.carry(mark.id, point(event))
    marks.hint(point(event))
  }
  const up = () => {
    const was = held.current
    held.current = null
    if (!was) return
    if (was.moved) {
      ui.region.set(null)
      void marks.letGo(mark.id)
      return
    }
    ui.active.set(active ? null : mark.id)
    seal.current?.focus({ preventScroll: true })
  }
  const keys = event => {
    if (['Backspace', 'Delete'].includes(event.key)) {
      event.preventDefault()
      event.stopPropagation()
      void marks.remove([mark.id])
      board.focus()
    }
    if (['Enter', ' '].includes(event.key)) {
      event.preventDefault()
      ui.active.set(mark.id)
      if (event.key === 'Enter') studio.openQuick(mark.shapeId, mark.id)
    }
  }
  const menu = event => {
    event.preventDefault()
    event.stopPropagation()
    const root = seal.current.closest('.st-root').getBoundingClientRect(),
      box = seal.current.getBoundingClientRect()
    studio.openMarkMenu(mark.id, { left: box.left - root.left, top: box.top - root.top, width: box.width, height: box.height })
  }
  const over = on => {
    if (held.current) return
    ui.lit.set(on ? mark.id : null)
    if (on)
      void marks.lookup(mark.id).then(seen => {
        const now = marks.get(mark.id)
        // Just put there, it is being said what it is on: that is not cut short.
        if (seen && now && ui.lit.get() === mark.id && ui.region.get()?.how !== 'flash')
          ui.region.set({ shapeId: now.shapeId, outline: seen.outline, name: now.name, how: 'ghost' })
      })
    else if (ui.region.get()?.how === 'ghost') ui.region.set(null)
  }
  return h(
    'div',
    {
      className: 'st-pin',
      'data-new': mark.fresh ? '' : undefined,
      'data-lit': lit ? '' : undefined,
      'data-chosen': active ? '' : undefined,
      'data-past': past ? '' : undefined,
      'data-flip': flip ? '' : undefined,
      'data-loose': mark.loose ? '' : undefined,
      style: { transform: `translate(${at.x}px, ${at.y}px)` },
    },
    h(
      'button',
      {
        ref: seal,
        type: 'button',
        className: 'st-seal',
        'aria-label': said.of(mark.n, mark.name ?? said.reading),
        'data-mark': mark.id,
        ...(!past && {
          onPointerDown: press,
          onPointerMove: move,
          onPointerUp: up,
          onPointerCancel: () => {
            held.current = null
            marks.moving.set(null)
          },
          onKeyDown: keys,
          onContextMenu: menu,
          onPointerEnter: () => over(true),
          onPointerLeave: () => over(false),
        }),
      },
      mark.n,
    ),
    active &&
      !mark.loose &&
      h(
        'button',
        {
          type: 'button',
          className: 'st-pill st-focus',
          tabIndex: -1,
          onPointerDown: event => event.stopPropagation(),
          onClick: () => studio.openQuick(mark.shapeId, mark.id),
        },
        said.pill,
        h('kbd', null, 'Tab'),
      ),
  )
}

// The outline in the picture's own pixels, laid on the board as the picture lies there.
function Region({ studio, board }) {
  const { ui } = studio,
    region = useValue('outline', () => ui.region.get(), [ui])
  useValue('outline camera', () => board.interaction.state.get().camera, [board])
  if (!region?.outline || !board.picture(region.shapeId)) return null
  const { d, matrix: own, w, h: tall } = region.outline,
    [a, b, c, e, x, y] = board.matrix(region.shapeId)
  const to = [a / w, b / w, c / tall, e / tall, x, y],
    show = { 'data-ghost': region.how === 'ghost' ? '' : undefined, 'data-flash': region.how === 'flash' ? '' : undefined }
  const spot = name(own, d, to)
  return h(
    Fragment,
    { key: region.key ?? 'ghost' },
    h(
      'svg',
      { className: 'st-region', width: 1, height: 1, ...show, 'aria-hidden': true },
      h(
        'g',
        { transform: `matrix(${to.join(' ')})` },
        [0, 1].map(i => h('path', { key: i, d, transform: `matrix(${own.join(' ')})` })),
      ),
    ),
    region.name &&
      h(
        'span',
        {
          className: 'st-region-name',
          ...show,
          style: { transform: `translate(${Math.round(Math.max(4, spot.x))}px, ${Math.round(Math.max(4, spot.y - 32))}px)` },
        },
        region.name,
      ),
  )
}
const boxes = new Map()
// Where the outline's top left lies on the screen, for its name.
function name(own, d, [a, b, c, e, x, y]) {
  if (!boxes.has(d)) {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path'),
      svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    path.setAttribute('d', d)
    svg.append(path)
    svg.style.cssText = 'position:absolute;visibility:hidden;width:0;height:0'
    document.body.append(svg)
    const { x: left, y: top } = path.getBBox()
    svg.remove()
    boxes.set(d, { left, top })
    if (boxes.size > 200) boxes.delete(boxes.keys().next().value)
  }
  const { left, top } = boxes.get(d),
    u = own[0] * left + own[2] * top + own[4],
    v = own[1] * left + own[3] * top + own[5]
  return { x: a * u + c * v + x, y: b * u + e * v + y }
}

// Marks put with the pointer: while marking, wherever one presses and lets go; at any time with ⌘ held on a
// picture. The editing layer does not hear of those presses; the wheel and the space bar still move the view.
export function MarkInput({ studio, board }) {
  const { ui, marks } = studio
  useEffect(() => {
    const { canvas, interaction } = board,
      held = { id: null }
    let space = false
    const point = event => {
      const box = canvas.getBoundingClientRect()
      return { x: event.clientX - box.left, y: event.clientY - box.top }
    }
    const mine = event =>
      !event.button &&
      !event.ctrlKey &&
      !space &&
      event.target.closest?.('.st-canvas') &&
      !interaction.state.get().textEditing &&
      (ui.marking.get() ||
        (event.metaKey &&
          !event.shiftKey &&
          !event.altKey &&
          interaction.state.get().toolId === 'select' &&
          interaction.state.get().mode === 'idle' &&
          Boolean(board.pictureAt(point(event)))))
    const stop = event => {
      event.preventDefault()
      event.stopImmediatePropagation()
    }
    const down = event => {
      if (event.st || !mine(event)) return
      stop(event)
      Object.assign(held, { id: event.pointerId, x: event.clientX, y: event.clientY, quick: !ui.marking.get(), event })
      canvas.focus({ preventScroll: true })
      if (!held.quick) marks.hint(point(event))
    }
    const move = event => {
      if (held.id === event.pointerId) {
        stop(event)
        // ⌘ and a drag stay the editing layer's: it is given the press after all.
        if (held.quick && Math.hypot(event.clientX - held.x, event.clientY - held.y) > 4) {
          held.id = null
          const again = new PointerEvent('pointerdown', held.event)
          again.st = true
          canvas.dispatchEvent(again)
        } else if (!held.quick) marks.hint(point(event))
        return
      }
      if (ui.marking.get() && !event.buttons) {
        marks.hint(event.target.closest?.('.st-canvas') ? point(event) : null)
        event.stopImmediatePropagation()
      }
    }
    const up = event => {
      if (held.id !== event.pointerId) return
      held.id = null
      stop(event)
      void marks.add(point(event))
    }
    const keys = event => {
      if (event.key === ' ') space = event.type === 'keydown' && !event.target.closest?.('input, textarea, [contenteditable="true"], button')
    }
    const leave = () => {
      if (ui.marking.get() && ui.region.get()?.how === 'ghost') ui.region.set(null)
    }
    const around = canvas.parentElement,
      view = canvas.ownerDocument.defaultView,
      on = { capture: true }
    around.addEventListener('pointerdown', down, on)
    around.addEventListener('pointermove', move, on)
    around.addEventListener('pointerup', up, on)
    around.addEventListener('pointercancel', up, on)
    canvas.addEventListener('pointerleave', leave)
    view.addEventListener('keydown', keys, on)
    view.addEventListener('keyup', keys, on)
    return () => {
      around.removeEventListener('pointerdown', down, on)
      around.removeEventListener('pointermove', move, on)
      around.removeEventListener('pointerup', up, on)
      around.removeEventListener('pointercancel', up, on)
      canvas.removeEventListener('pointerleave', leave)
      view.removeEventListener('keydown', keys, on)
      view.removeEventListener('keyup', keys, on)
    }
  }, [studio, board])
  // Another tool taken by its key ends the marking.
  const tool = useValue('tool', () => board.interaction.state.get().toolId, [board])
  useEffect(() => {
    if (tool !== 'select' && ui.marking.get()) studio.setMarking(false)
  }, [tool])
  return null
}
