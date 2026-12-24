// The clip of a cover over a frame being filled (making.js): the whole of it but for what stands over the
// frame (`over`, boxes on the board) and, where it is `held`, its corners, on which its handles stand.
const corner = 5

export function cutOut({ bounds, rotation, over }, zoom, held) {
  const w = bounds.w * zoom, h = bounds.h * zoom, holes = over.map(box => within(box, bounds, rotation, zoom))
  if (held) for (const x of [0, w]) for (const y of [0, h]) holes.push([x - corner, y - corner, x + corner, y + corner])
  const seen = holes.map(([a, b, c, d]) => [Math.max(a, 0), Math.max(b, 0), Math.min(c, w), Math.min(d, h)]).filter(([a, b, c, d]) => a < c && b < d)
  if (!seen.length) return undefined
  const ring = box => { const [a, b, c, d] = box.map(n => Math.round(n * 100) / 100); return `M${a} ${b}H${c}V${d}H${a}Z` }
  return `path(evenodd, "${[[0, 0, w, h], ...apart(seen)].map(ring).join('')}")`
}

// A box on the board as it lies in the cover, which is turned about its top left corner.
function within(box, bounds, rotation, zoom) {
  const cos = Math.cos(rotation), sin = Math.sin(rotation), xs = [], ys = []
  for (const x of [box.x - bounds.x, box.x + box.w - bounds.x]) for (const y of [box.y - bounds.y, box.y + box.h - bounds.y]) {
    xs.push((x * cos + y * sin) * zoom)
    ys.push((y * cos - x * sin) * zoom)
  }
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
}

// Holes that overlap would fill each other in: they are made one that holds both.
function apart(boxes) {
  const done = []
  for (let box of boxes) {
    for (let i = 0; i < done.length; i++) {
      const [a, b, c, d] = done[i]
      if (a >= box[2] || c <= box[0] || b >= box[3] || d <= box[1]) continue
      box = [Math.min(a, box[0]), Math.min(b, box[1]), Math.max(c, box[2]), Math.max(d, box[3])]
      done.splice(i, 1)
      i = -1
    }
    done.push(box)
  }
  return done
}
