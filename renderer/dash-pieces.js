import { distance, pathPoint, splitCubic } from './connection-path.js'
import { DASH_ENDS } from './geo-metrics.js'

// 2026-12-04, isolated legacy (#379): a line is dashed piece by piece, each piece laid out by
// itself (dashLayout): a shape side by side and its curves between corners, a line segment by
// segment, an elbow leg by leg, the x-box arm by arm. A piece is a run of segments, each
// [from, to] straight or [from, control, control, to] a cubic.

// A cubic's length by Gravesen's estimate, half the chord plus half the control polygon, on
// halves until the two agree to a billionth. Legacy's own lengths differ by a ten-thousandth.
function cubicLength(segment, depth = 0) {
  const [a, b, c, d] = segment, chord = distance(a, d), around = distance(a, b) + distance(b, c) + distance(c, d)
  if (around - chord < 1e-9 || depth >= 24) return (chord + around) / 2
  const [first, second] = splitCubic(segment, .5)
  return cubicLength(first, depth + 1) + cubicLength(second, depth + 1)
}
const segmentLength = segment => segment.length === 4 ? cubicLength(segment) : distance(segment[0], segment[1])

// The segments between consecutive points, closing back to the first when closed.
export const edges = (points, closed = false) => points.slice(0, closed ? points.length : -1)
  .map((point, i) => [point, points[(i + 1) % points.length]])

export function dashPiece(run, ends) {
  const words = [`M${pathPoint(run[0][0])}`, ...run.map(segment => `${segment.length === 4 ? 'C' : 'L'}${segment.slice(1).map(pathPoint).join(' ')}`)]
  return Object.freeze({ d: words.join(' '), length: run.reduce((sum, segment) => sum + segmentLength(segment), 0), ends })
}

// The runs of one line, in order: each meets the next, and on a closed line the last meets the
// first; an open line's own two ends are open. A run of no length is not drawn.
export function dashPieces(runs, closed) {
  const { open, joined } = DASH_ENDS
  return runs.map((run, i) => dashPiece(run, [closed || i ? joined : open, closed || i < runs.length - 1 ? joined : open]))
    .filter(piece => piece.length > 0)
}
