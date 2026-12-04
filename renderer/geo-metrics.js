// 2026-11-25 对照运行中的旧版画面测量，未参照任何源码。
// Document units; 402% screenshot at DPR 2, calibrated by a 100 × 40 rectangle.
export const STROKE_WIDTHS = Object.freeze({ s: 2, m: 3.5, l: 5, xl: 10 })
// 2026-12-04, isolated legacy (#379): the dash array and offset of 2,940 pieces drawn dashed or
// dotted (every shape's sides and curves, the x-box arms and the tick, straight, bent and elbow
// arrows and lines, 1 to 400 long, four pens) all follow these rules.
// Each piece is laid out by itself. A dash aims at twice the pen, a dot at a hundredth of it, but
// never at more than a quarter of the piece; half of that is its reach. An end that meets another
// piece (a corner, a joint) runs on by the reach, so the marks from both sides meet over it; an
// x-box arm leaving its corner starts two reaches in. Ends are counted in reaches (DASH_ENDS).
export const DASH_ENDS = Object.freeze({ open: 0, joined: 1, clear: -2 })
// As many marks as the aim fits: a dash with a gap as long, a dot in two pens. Dashes take half
// the run and gaps the rest; dots a two-hundredth. Fewer than three dashes are dash, gap, dash in
// thirds; a run too short for one mark is drawn whole: one dash over it all, or for dots no
// dashes at all (null), as legacy's Infinity and NaN there leave the browser drawing it plain.
export const DASH_METRICS = Object.freeze({
  dashAim: 2, dotDivisor: 100, dashSpan: 2, dotSpan: 200, dashShare: 1 / 2, dotShare: 1 / 200, fewestDashes: 3
})
// Pattern cell/line widths are local document units, shared by every shape.
export const PATTERN_METRICS = Object.freeze({ cell: 8, lineWidth: 1.25, dashLength: 2, strokesPerCell: 3 })
// A chord of a curved outline strays at most max(0.1 units, longest side / 8192) from its curve.
// The independently designed cloud uses 256 uniformly spaced samples.
export const CURVE_METRICS = Object.freeze({ minimumTolerance: 0.1, relativeTolerance: 1 / 8192, silhouetteSamples: 256 })

export function strokeWidth(props) {
  return (STROKE_WIDTHS[props.size] || STROKE_WIDTHS.m) * (props.scale || 1)
}

export function dashLayout(props, length, ends = [DASH_ENDS.open, DASH_ENDS.open]) {
  if (!['dashed', 'dotted'].includes(props.dash)) return null
  const width = strokeWidth(props), dotted = props.dash === 'dotted', m = DASH_METRICS
  // Divided, as legacy does: 3.5 / 100 × 200 is a hair over 7, so a run of 14 holds one dot.
  const aim = dotted ? width / m.dotDivisor : width * m.dashAim
  const reach = Math.min(aim, length / 4) / 2
  const total = length + reach * (ends[0] + ends[1]), offset = reach * ends[0]
  const count = Math.floor(total / (aim * (dotted ? m.dotSpan : m.dashSpan)))
  if (count < 1) return dotted ? null : { array: [total, 0], offset }
  if (!dotted && count < m.fewestDashes) return { array: [total / 3, total / 3], offset }
  const share = dotted ? m.dotShare : m.dashShare
  return { array: [total * share / count, total * (1 - share) / Math.max(1, count - 1)], offset }
}
