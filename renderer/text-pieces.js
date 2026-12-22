import { fontMetrics, measureText } from './text-measure.js'
import { runFace, shapedTogether, sliceTextRuns } from './text-runs.js'

// What is painted where on one line: groups from left to right, each shaped as a
// whole and holding one piece per format. Tabs only take up room. Positions are
// relative to the line's left edge, so the page and exports place text alike.
export function linePieces(line, font) {
  const cuts = line.order || [{ start: line.start, end: line.end, rtl: false }]
  const groups = new Map()
  // Spaces hanging past the edge are not painted, but a highlight covers them.
  const hanging = line.order && line.inkEnd < line.end && { start: line.inkEnd, end: line.end, rtl: line.direction === 'rtl' }
  let offset = 0
  // Widths accumulate in reading order: a tab stop depends on the text before it.
  for (const cut of [...cuts, ...(hanging ? [hanging] : [])].sort((a, b) => a.start - b.start)) {
    const list = []
    for (const run of sliceTextRuns(line.runs, cut.start, cut.end)) {
      let at = run.start
      for (const text of run.text.split(/(\t)/u)) {
        if (!text) continue
        const tab = text === '\t', previous = list.at(-1)
        const [slice] = sliceTextRuns([run], at, at + text.length)
        const piece = { text, run: slice }
        if (tab || !previous || previous.tab || !shapedTogether(previous.pieces[0].run, run)) list.push({ tab, rtl: cut.rtl, pieces: [piece] })
        else previous.pieces.push(piece)
        at += text.length
      }
    }
    for (const group of list) {
      const text = group.pieces.map(piece => piece.text).join(''), { run } = group.pieces[0]
      const measure = end => measureText(text, { ...runFace(run, font), size: line.size, offset, end, base: { font, weight: line.weight } }).width
      group.width = measure(text.length)
      let at = 0
      for (const piece of group.pieces) { piece.left = measure(at); at += piece.text.length }
      group.pieces.forEach((piece, i) => { piece.width = (group.pieces[i + 1]?.left ?? group.width) - piece.left })
      offset += group.width
    }
    groups.set(cut, list)
  }
  let left = 0
  const placed = [], order = !hanging ? cuts : hanging.rtl ? [hanging, ...cuts] : [...cuts, hanging]
  if (hanging?.rtl) left = -groups.get(hanging).reduce((sum, group) => sum + group.width, 0)
  for (const cut of order) {
    const list = groups.get(cut)
    for (const group of cut.rtl ? [...list].reverse() : list) {
      const pieces = group.pieces.map(piece => ({ ...piece, left: left + (group.rtl ? group.width - piece.left - piece.width : piece.left) }))
      placed.push({ ...group, left, pieces })
      left += group.width
    }
  }
  return placed
}

// Highlighted areas of one line. Neighbouring pieces of one highlighted stretch
// share an area: edges that meet would show as a seam at fractional zoom.
export function lineHighlights(line, font, groups) {
  const areas = []
  let open = null
  for (const group of groups) for (const { run, left, width } of group.rtl ? [...group.pieces].reverse() : group.pieces) {
    if (!run.highlight) { open = null; continue }
    if (!open || open.run.mark !== run.mark) areas.push(open = { run, left, opens: false, closes: false })
    Object.assign(open, { width: left + width - open.left, opens: open.opens || run.opens, closes: open.closes || run.closes })
  }
  return areas.filter(area => area.width > 0).map(({ run, left, width, opens, closes }) => {
    const { ascent, descent } = fontMetrics({ ...runFace(run, font), size: line.size })
    const [starts, ends] = line.direction === 'rtl' ? [closes, opens] : [opens, closes]
    return { left, top: line.baseline - ascent, width, height: ascent + descent, starts, ends }
  })
}
