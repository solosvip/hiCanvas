import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { toolbarEdge } from './kit/index.js'

// Moving the toolbar by its handle (#438), as the old one moves (Cowart, MIT): dragged with the
// main button, or with the arrow keys (10 at a time, 40 with Shift, whatever else is held),
// never nearer the window's edge than ui-toolbar-edge. Each move of the pointer is added to where
// the bar is, so one stopped at an edge comes away as soon as the pointer turns back. When the
// window or the bar changes size it is pulled back inside: once the bar is laid out for the window's
// new `width`, as the old one's is at once (#451), not while it still has the old width's tools.
// `bar` is the element moved; the offset from where it rests is returned, with the handle's events.
const step = 10, bigStep = 40
const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
const within = (value, low, high) => Math.min(Math.max(value, low), Math.max(low, high))

export function useToolbarDrag(bar, width) {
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
  const shown = useRef(width)
  shown.current = width
  useLayoutEffect(() => { move(now.current) }, [width, move])
  useEffect(() => {
    const area = bar.current?.closest('.ui-root'), view = area?.ownerDocument.defaultView
    if (!area || !view?.ResizeObserver) return undefined
    const watch = new view.ResizeObserver(() => { if (area.clientWidth === shown.current) move(now.current) })
    watch.observe(area)
    watch.observe(bar.current)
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
      press.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY }
      setDragging(true)
    },
    onPointerMove: event => {
      const last = press.current
      if (last?.pointerId !== event.pointerId) return
      move({ x: now.current.x + event.clientX - last.x, y: now.current.y + event.clientY - last.y })
      last.x = event.clientX
      last.y = event.clientY
    },
    onPointerUp: end,
    onPointerCancel: end,
    onLostPointerCapture: end,
    onKeyDown: event => {
      const direction = arrows[event.key]
      if (!direction) return
      event.preventDefault()
      const distance = event.shiftKey ? bigStep : step
      move({ x: now.current.x + direction[0] * distance, y: now.current.y + direction[1] * distance })
    },
  }
  return { offset, handle }
}
