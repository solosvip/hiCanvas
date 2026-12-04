import { distance, pathPoint, splitCubic } from './connection-path.js'

// A run of cubic pieces, each [start, control, control, end], the way a curved arrow is drawn.
// An outline that stops short of a head or a label takes the part of these very curves, so it
// lies on the drawn line instead of on the chords that stand for it (#377).

const at = (piece, t) => splitCubic(piece, t)[0][3]

// The piece between two of its own fractions.
function part(piece, from, to) {
  const [head] = splitCubic(piece, to)
  return to > 0 ? splitCubic(head, from / to)[1] : [piece[0], piece[0], piece[0], piece[0]]
}

// Where on the pieces a point lies: the piece and how far along it, closest first by samples,
// then narrowed down.
function place(pieces, point) {
  let best = { index: 0, t: 0, gap: Infinity }
  pieces.forEach((piece, index) => {
    for (let i = 0; i <= 32; i++) {
      const gap = distance(at(piece, i / 32), point)
      if (gap < best.gap) best = { index, t: i / 32, gap }
    }
  })
  let low = Math.max(0, best.t - 1 / 32), high = Math.min(1, best.t + 1 / 32)
  for (let i = 0; i < 40; i++) {
    const a = low + (high - low) / 3, b = high - (high - low) / 3
    if (distance(at(pieces[best.index], a), point) < distance(at(pieces[best.index], b), point)) high = b
    else low = a
  }
  return { index: best.index, t: (low + high) / 2 }
}

// Path text for the curve between two points on it, in the pieces' order.
export function curveBetween(pieces, from, to) {
  const start = place(pieces, from), end = place(pieces, to), words = []
  for (let index = start.index; index <= end.index; index++) {
    const a = index === start.index ? start.t : 0, b = index === end.index ? end.t : 1
    const [p0, p1, p2, p3] = part(pieces[index], a, b)
    if (!words.length) words.push(`M${pathPoint(p0)}`)
    words.push(`C${[p1, p2, p3].map(pathPoint).join(' ')}`)
  }
  return words.join(' ')
}
