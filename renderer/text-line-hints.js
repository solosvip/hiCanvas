import { breakOpportunities } from './text-wrap.js'

// Where the box words are edited in needs telling to break its lines as the board does (#730). The
// browser wraps at white space, between Chinese, Japanese and Korean characters and within a word
// too long for a line by itself; the other places the model breaks at, mostly inside web addresses,
// it does not take on its own. The model's lines are the only source: a hint goes where one of them
// ends at a break the model allows.
const takenByTheBrowser = /[\s\u00ad]$|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u

// The document's words as the layout reads them (richTextRuns), and where each stretch of them
// starts in the document.
function words(doc) {
  let text = ''
  const stretches = []
  doc.descendants((node, position) => {
    if (!node.isTextblock && !(node.isBlock && node.isLeaf)) return true
    if (stretches.length) text += '\n'
    stretches.push({ offset: text.length, position: position + 1 })
    node.forEach((child, childOffset) => {
      const value = child.isText ? child.text : child.type.name === 'hardBreak' ? '\n' : ''
      if (value) stretches.push({ offset: text.length, position: position + 1 + childOffset })
      text += value
    })
    return false
  })
  return { text, stretches }
}

// The places in `doc` for hints, given the model's `lines` of it. None when the lines are not of
// these words: the record lags behind the text being edited while the two are in conflict.
export function lineHintPositions(doc, lines) {
  const { text, stretches } = words(doc)
  if (!lines.every(line => text.slice(line.start, line.end) === line.text)) return []
  const wrapped = lines.filter(line => line.wrapped && !line.hyphenated)
  if (!wrapped.length) return []
  const allowed = new Set(breakOpportunities(text))
  return wrapped.map(line => line.end)
    .filter(end => allowed.has(end) && !takenByTheBrowser.test(text.slice(end - 1, end)) && !takenByTheBrowser.test(text.slice(end, end + 1)))
    .map(end => {
      const { offset, position } = stretches.findLast(stretch => stretch.offset <= end)
      return position + end - offset
    })
}
