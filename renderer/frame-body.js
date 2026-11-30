import { createElement as h, useLayoutEffect, useRef } from 'react'
import { react } from '@tldraw/state'
import { framePaint } from './palette.js'

// Body and line belong to the theme, whatever the frame's own colour is. 2026-11-30 在
// 隔离旧版逐像素读（缩放 0.05 到 8）：边线紧贴画框外缘，任何缩放都是屏幕 1 像素，选中
// 时不变；里面的内容裁到画框边缘，盖不住它。An export is drawn at its own size.
export function frameRect(props, theme) {
  const paint = framePaint(theme)
  return h('rect', { x: -.5, y: -.5, width: props.w + 1, height: props.h + 1, fill: paint.fill, stroke: paint.stroke, strokeWidth: 1 })
}

// On the page the line is a sheet behind the opaque body, one screen pixel larger on
// each side. It follows the zoom by its transform alone, written straight to it: a
// stroke that grows would lay the board out at every step.
const lineTransform = (w, height, zoom) => `translate(${-1 / zoom}px, ${-1 / zoom}px) scale(${w + 2 / zoom}, ${height + 2 / zoom})`
// One listener for all frames of a board: moving the board costs them nothing.
const boards = new WeakMap()
export function followZoom(camera, line) {
  const board = boards.get(camera) || boards.set(camera, { lines: new Set() }).get(camera)
  line(camera.get().z); board.lines.add(line)
  board.stop ||= react('frame lines', () => { const zoom = camera.get().z; if (zoom !== board.zoom) board.lines.forEach(line => line(board.zoom = zoom)) })
  return () => { board.lines.delete(line); if (!board.lines.size) { board.stop(); boards.delete(camera) } }
}
function FrameLine({ w, height, theme, camera }) {
  const line = useRef(null)
  useLayoutEffect(() => followZoom(camera, zoom => { line.current.style.transform = lineTransform(w, height, zoom) }), [w, height, camera])
  return h('div', { ref: line, 'data-frame-line': '', style: { position: 'absolute', left: 0, top: 0, width: 1, height: 1, background: framePaint(theme).stroke, transformOrigin: '0 0', transform: lineTransform(w, height, camera.get().z) } })
}

export function FrameBody({ props: { w, h: height }, theme, camera }) {
  return [h(FrameLine, { key: 'line', w, height, theme, camera }),
    h('svg', { key: 'body', width: w, height, overflow: 'visible', style: { position: 'relative' } }, h('rect', { width: w, height, fill: framePaint(theme).fill }))]
}
