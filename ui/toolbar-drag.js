import { useCallback, useEffect, useRef, useState } from 'react'
import { toolbarEdge } from './kit/tokens.js'

// Moving the toolbar by its handle (#438), as the old one moves (Cowart, MIT): dragged with the
// main button, or with the arrow keys (10 at a time, 40 with Shift), never nearer the window's
// edge than ui-toolbar-edge; when the window shrinks it is pulled back inside. `bar` is the
// element moved; the offset from where it rests is returned, with the handle's events.
const step = 10, bigStep = 40
const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
const within = (value, low, high) => Math.min(Math.max(value, low), Math.max(low, high))

export function useToolbarDrag(bar) {
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [dragging, setDragging] = useState(false)
  const now = useRef(offset), press = useRef(null)
  // Where the bar may go: its resting place is where it is less the offset it has now.
  const inside = useCallback(next => {
    const element = bar.current, area = element?.closest('.ui-root')
    if (!element || !area) return next
    const box = element.getBoundingClientRect(), room = area.getBoundingClientRect()
    const left = box.left - now.current.x, top = box.top - now.current.y
    return {
      x: within(next.x, room.left + toolbarEdge - left, room.right - toolbarEdge - box.width - left),
      y: within(next.y, room.top + toolbarEdge - top, room.bottom - toolbarEdge - box.height - top),
    }
  }, [bar])
  const move = useCallback(next => {
    const placed = inside(next)
    if (placed.x === now.current.x && placed.y === now.current.y) return
    now.current = placed
    setOffset(placed)
  }, [inside])
  useEffect(() => {
    const area = bar.current?.closest('.ui-root'), view = area?.ownerDocument.defaultView
    if (!area || !view?.ResizeObserver) return undefined
    const watch = new view.ResizeObserver(() => move(now.current))
    watch.observe(area)
    return () => watch.disconnect()
  }, [bar, move])
  const end = event => {
    if (press.current?.pointerId !== event.pointerId) return
    press.current = null
    setDragging(false)
  }
  const handle = {
    'data-dragging': dragging || undefined,
    onPointerDown: event => {
      if (event.button !== 0 || press.current) return
      event.currentTarget.setPointerCapture?.(event.pointerId)
      press.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, from: now.current }
      setDragging(true)
    },
    onPointerMove: event => {
      const start = press.current
      if (start?.pointerId === event.pointerId) move({ x: start.from.x + event.clientX - start.x, y: start.from.y + event.clientY - start.y })
    },
    onPointerUp: end,
    onPointerCancel: end,
    onLostPointerCapture: end,
    onKeyDown: event => {
      const direction = arrows[event.key]
      if (!direction || event.metaKey || event.ctrlKey || event.altKey) return
      event.preventDefault()
      const distance = event.shiftKey ? bigStep : step
      move({ x: now.current.x + direction[0] * distance, y: now.current.y + direction[1] * distance })
    },
  }
  return { offset, handle }
}
