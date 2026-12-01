import { createElement as h } from 'react'
import { useValue } from '@tldraw/state-react'

// The frame of the group one is inside: part of the group itself, so its members
// cover it. 2026-12-01, isolated legacy read at four pixels to the CSS pixel, zooms
// .25 to 4: one screen px, round ends, black at 50% or near white on a dark board.
// Each side, L screen px long, has round(L / 8) dashes sharing half of L + 4 and the
// gaps between them the other half, and begins and ends with half a dash of 4 px.
// Not the rule of the dashes around a selected group: those begin with half of
// whatever length a dash comes to.
const style = Object.freeze({ position: 'absolute', left: 'var(--spacing-none)', top: 'var(--spacing-none)', overflow: 'visible', pointerEvents: 'none' })
const dash = 4, period = 8

function Dashes({ bounds: { x, y, w, h: height }, camera }) {
  const zoom = useValue('zoom', () => camera.get().z, [camera])
  const corners = [[x, y], [x + w, y], [x + w, y + height], [x, y + height]]
  return h('svg', { width: 1, height: 1, style, 'data-group-frame': '' }, corners.map(([x1, y1], i) => {
    const [x2, y2] = corners[(i + 1) % 4], length = Math.hypot(x2 - x1, y2 - y1) * zoom, count = Math.round(length / period), shared = (length + dash) / 2
    return h('line', { key: i, x1, y1, x2, y2, strokeLinecap: 'round', style: { stroke: 'var(--color-overlay-group)', strokeWidth: `calc(var(--spacing-overlay-group-stroke) / ${zoom})` },
      ...(count > 1 && { strokeDasharray: `${shared / count / zoom} ${shared / (count - 1) / zoom}`, strokeDashoffset: dash / 2 / zoom }) })
  }))
}

export function GroupFrame({ scene, id, camera }) {
  const bounds = useValue('focused group', () => { const group = scene.focusedGroup?.get(); return group?.id === id ? group.bounds : null }, [scene, id])
  return bounds ? h(Dashes, { bounds, camera }) : null
}
