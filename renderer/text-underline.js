import { textGlyphs } from './text-measure.js'

// WebKit leaves a line under text out where a letter crosses its band, and as much more
// on both sides as the line is thick. Its SVG text does neither that nor the thickness
// of HTML text, so a picture draws the line itself (measured at five sizes, #709).

const between = (points, t) => points.length === 1 ? points[0]
  : between(points.slice(1).map(([x, y], i) => [points[i][0] + (x - points[i][0]) * t, points[i][1] + (y - points[i][1]) * t]), t)

// How far a glyph's outline reaches, left to right, inside a band of font units (y up).
function crossing(glyph, low, high) {
  let from = Infinity, to = -Infinity, at, start
  const edge = (x, y) => {
    const [px, py] = at
    at = [x, y]
    if (Math.max(py, y) < low || Math.min(py, y) > high) return
    for (const t of py === y ? [0, 1] : [low, high].map(level => Math.max(0, Math.min(1, (level - py) / (y - py))))) {
      from = Math.min(from, px + (x - px) * t)
      to = Math.max(to, px + (x - px) * t)
    }
  }
  for (const { command, args } of glyph.path.commands) {
    if (command === 'moveTo') at = start = args
    else if (command === 'closePath') edge(...start)
    else if (command === 'lineTo') edge(...args)
    else {
      const points = [at, ...Array.from({ length: args.length / 2 }, (_, i) => args.slice(i * 2, i * 2 + 2))]
      for (let step = 1; step <= 12; step++) edge(...between(points, step / 12))
    }
  }
  return from <= to ? [from, to] : null
}

// The stretches of a line that are drawn, from the start of its text: `top` is the
// distance from the baseline down to the line, in CSS px like its thickness.
export function underlineStretches(text, face, width, top, thickness) {
  const stretches = []
  let at = 0
  const gaps = textGlyphs(text, face).flatMap(({ glyph, x, scale }) => {
    const low = -(top + thickness) / scale, high = -top / scale
    const found = glyph.bbox.minY < high && crossing(glyph, low, high)
    return found ? [[x + found[0] * scale - thickness, x + found[1] * scale + thickness]] : []
  }).sort((a, b) => a[0] - b[0])
  for (const [from, to] of [...gaps, [width, width]]) {
    if (Math.min(from, width) > at) stretches.push([at, Math.min(from, width)])
    at = Math.max(at, to)
  }
  return stretches
}
