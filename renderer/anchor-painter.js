import { connectionView } from './connection-view.js'
import { polyline } from './connection-path.js'

// The dashes from the tip of a bound arrow, along its route, to what it holds on to.
// 2026-12-01, isolated legacy at four pixels to the CSS pixel, 38 lengths, zooms .25
// to 4, every size of arrow, light and dark: 2 px wide with round ends, black or
// near white at 16%, the same on the screen at every zoom. They end short of the
// anchor by the radius of its mark: a cross of 3 px each way (3√2) where the arrow is
// aimed at a spot, a ring of 4 px where it is aimed at the object. Of what is left,
// 4 px at either end are kept free and the rest, L long, holds floor(L / 8) dashes:
// three or more of L / 2n each, the gaps sharing the other half; one or two of L / 3,
// as far apart. Under 8 px there are no gaps and no free ends. The cross is turned
// with the arrow. An exact end goes all the way and has neither.
export function createAnchorLines(store) {
  let kept = null
  return id => {
    if (!id) { kept = null; return empty }
    const chain = []
    for (let record = store.get(id); record?.typeName === 'shape' && !chain.includes(record); record = store.get(record.parentId)) chain.push(record)
    const geometry = chain.length ? connectionView(store).get(id) : null
    if (kept && kept.geometry === geometry && kept.chain.length === chain.length && chain.every((record, i) => record === kept.chain[i])) return kept.value
    const turn = chain.reduce((sum, record) => sum + (record.rotation || 0), 0)
    const page = point => chain.reduce((p, { x, y, rotation = 0 }) => ({ x: x + p.x * Math.cos(rotation) - p.y * Math.sin(rotation), y: y + p.x * Math.sin(rotation) + p.y * Math.cos(rotation) }), point)
    const origin = page({ x: 0, y: 0 })
    const value = ['start', 'end'].map(terminal => geometry?.anchorLine?.(terminal)).filter(Boolean).map(({ points, precise, angle }) => {
      const path = polyline(points.map(point => { const p = page(point); return { x: p.x - origin.x, y: p.y - origin.y } }))
      return Object.freeze({ origin, path, anchor: path.points.at(-1), precise, angle: angle + turn })
    })
    kept = { geometry, chain, value: Object.freeze(value) }
    return kept.value
  }
}
const empty = Object.freeze([])

// Everything here in screen pixels.
export function dashesOf(length, precise, { anchorInset, anchorCross, anchorRing, period }) {
  const drawn = length - (precise ? anchorCross * Math.SQRT2 : anchorRing), room = drawn - anchorInset * 2, count = Math.floor(room / period)
  if (!(drawn > 0)) return null
  if (count < 1) return { drawn, pattern: empty }
  return { drawn, pattern: count < 3 ? [room / 3, room / 3] : [room / 2 / count, room / 2 / (count - 1)] }
}

export function paintAnchors(context, { view, ratio, paint }, lines, marks) {
  Object.assign(context, { strokeStyle: paint.anchor, lineCap: 'round', lineJoin: 'round' })
  for (const { origin, path, anchor, precise, angle } of lines) {
    const { z } = view, k = z * ratio, x = (origin.x + view.x) * k, y = (origin.y + view.y) * k, dashes = dashesOf(path.length * z, precise, paint)
    if (dashes) {
      context.setTransform(k, 0, 0, k, x, y)
      context.lineWidth = paint.anchorStroke / z
      context.setLineDash(dashes.pattern.map(length => length / z)); context.lineDashOffset = -paint.anchorInset / z
      context.beginPath()
      path.slice(0, dashes.drawn / z).points.forEach((p, i) => i ? context.lineTo(p.x, p.y) : context.moveTo(p.x, p.y))
      context.stroke()
      context.setLineDash(empty)
    }
    if (!marks) continue
    const cos = Math.cos(angle) * ratio, sin = Math.sin(angle) * ratio, arm = paint.anchorCross
    context.setTransform(cos, sin, -sin, cos, x + anchor.x * k, y + anchor.y * k)
    context.lineWidth = paint.anchorStroke
    context.beginPath()
    if (precise) { context.moveTo(-arm, -arm); context.lineTo(arm, arm); context.moveTo(-arm, arm); context.lineTo(arm, -arm) }
    else context.arc(0, 0, paint.anchorRing, 0, Math.PI * 2)
    context.stroke()
  }
}
