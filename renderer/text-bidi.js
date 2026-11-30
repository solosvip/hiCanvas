// Unicode Bidirectional Algorithm (UAX #9) for one block whose base direction is
// already known. Pure data: the same order is painted in the page and in exports.
// Explicit embedding controls are not interpreted; richTextRuns reports them.
const pattern = {
  NSM: /[\p{Mn}\p{Me}]/u,
  EN: /[0-9\u00b2\u00b3\u00b9\u06f0-\u06f9\u2070-\u2079\u2080-\u2089\uff10-\uff19]/u,
  AN: /[\u0600-\u0605\u0660-\u0669\u066b\u066c\u06dd]/u,
  ES: /[+\-\u207a\u207b\u208a\u208b\u2212\ufb29\ufe62\ufe63\uff0b\uff0d]/u,
  ET: /[#$%\u00a2-\u00a5\u00b0\u00b1\u0609\u060a\u066a\u2030-\u2034\u20a0-\u20c0\u2213\ufe5f\ufe69\ufe6a\uff03-\uff05\uffe0\uffe1\uffe5\uffe6]/u,
  CS: /[,./:\u00a0\u060c\u202f\u2044\ufe50\ufe52\ufe55\uff0c\uff0e\uff0f\uff1a]/u,
  BN: /[\u00ad\u200b-\u200d\u202a-\u202e\u2060-\u2069\ufeff]|[\0-\x08\x0e-\x1b\x7f-\x84\x86-\x9f]/u,
  S: /[\t\v\x1f]/u,
  WS: /[ \f\u1680\u2000-\u200a\u2028\u205f\u3000]/u,
  ON: /[\u0606\u0607\u060e\u060f\u06de\u06e9]/u,
  AL: /[\u0600-\u07bf\u0860-\u08ff\ufb50-\ufdff\ufe70-\ufeff\u061c]|[\u{1ec70}-\u{1ecbf}\u{1ed00}-\u{1ed4f}\u{1ee00}-\u{1eeff}]/u,
  R: /[\u0590-\u05ff\u07c0-\u085f\ufb1d-\ufb4f\u200f]|[\u{10800}-\u{10fff}\u{1e800}-\u{1efff}]/u,
  L: /[\p{L}\p{Nd}\p{Nl}\p{Mc}\u200e]/u,
}
const classes = new Map()
function bidiClass(char) {
  if (!classes.has(char)) {
    if (classes.size >= 8192) classes.clear()
    classes.set(char, Object.keys(pattern).find(name => pattern[name].test(char)) || 'ON')
  }
  return classes.get(char)
}

const rightToLeft = /[\u0590-\u08ff\u200f\ufb1d-\ufdff\ufe70-\ufeff]|[\u{10800}-\u{10fff}\u{1e800}-\u{1efff}]/u
export const hasRightToLeft = text => rightToLeft.test(text)
export const bidiControls = /[\u202a-\u202e\u2066-\u2069]/u

// The HTML dir=auto rule: the first strong character decides, otherwise ltr.
export function textDirection(text) {
  for (const char of text) {
    const type = bidiClass(char)
    if (type === 'L') return 'ltr'
    if (type === 'R' || type === 'AL') return 'rtl'
  }
  return 'ltr'
}

const brackets = new Map(), closing = new Map()
for (const pair of ['()', '[]', '{}', '⁅⁆', '⁽⁾', '₍₎', '〈〉', '❨❩', '❪❫', '❬❭', '❮❯', '❰❱', '❲❳', '❴❵', '⟦⟧', '⟨⟩', '⟪⟫', '⟮⟯', '⦃⦄', '⦅⦆', '⸨⸩', '〈〉', '《》', '「」', '『』', '【】', '〔〕', '〖〗', '〘〙', '〚〛', '（）', '［］', '｛｝', '｟｠', '｢｣']) {
  const [open, close] = [...pair]
  brackets.set(open, close); closing.set(close, open)
}

// Brackets inside right-to-left text are drawn, and so measured, as their mirror.
const mirror = new Map([...brackets, ...closing, ['<', '>'], ['>', '<'], ['«', '»'], ['»', '«'], ['‹', '›'], ['›', '‹'], ['≤', '≥'], ['≥', '≤']])
export const mirrored = text => [...text].map(char => mirror.get(char) || char).join('')

// Per code unit, whether browsers shape it as Hebrew: digits and punctuation
// follow the script before them, and a closing bracket the one of its opening.
export function hebrewScript(text) {
  const flags = [], open = []
  let current
  for (const char of text) {
    if (/\p{Script=Hebrew}/u.test(char)) current = true
    else if (brackets.has(char)) open.push({ close: brackets.get(char), script: current })
    else if (closing.has(char)) { const at = open.findLastIndex(item => item.close === char); if (at >= 0) { current = open[at].script ?? current; open.length = at } }
    else if (!/[\p{Script=Common}\p{Script=Inherited}]/u.test(char)) current = false
    for (let i = 0; i < char.length; i++) flags.push(current)
  }
  const first = flags.find(flag => flag !== undefined) ?? false
  return flags.map(flag => flag ?? first)
}

// Levels of one paragraph. `items` excludes ignorable characters (rule X9).
function resolveParagraph(items, base) {
  const start = base ? 'R' : 'L', types = items.map(item => item.type), count = types.length
  let previous = start
  for (let i = 0; i < count; i++) { if (types[i] === 'NSM') types[i] = previous; previous = types[i] }
  for (let i = 0, strong = start; i < count; i++) {
    if (['L', 'R', 'AL'].includes(types[i])) strong = types[i]
    else if (types[i] === 'EN' && strong === 'AL') types[i] = 'AN'
  }
  for (let i = 0; i < count; i++) if (types[i] === 'AL') types[i] = 'R'
  for (let i = 1; i < count - 1; i++) {
    const before = types[i - 1], after = types[i + 1]
    if (types[i] === 'ES' && before === 'EN' && after === 'EN') types[i] = 'EN'
    else if (types[i] === 'CS' && before === after && (before === 'EN' || before === 'AN')) types[i] = before
  }
  for (let i = 0; i < count;) {
    if (types[i] !== 'ET') { i++; continue }
    let end = i
    while (end < count && types[end] === 'ET') end++
    if (types[i - 1] === 'EN' || types[end] === 'EN') types.fill('EN', i, end)
    i = end
  }
  for (let i = 0, strong = start; i < count; i++) {
    if (['ES', 'ET', 'CS'].includes(types[i])) types[i] = 'ON'
    if (types[i] === 'L' || types[i] === 'R') strong = types[i]
    else if (types[i] === 'EN' && strong === 'L') types[i] = 'L'
  }
  // For neutrals both number types count as right-to-left.
  const strength = type => type === 'L' ? 'L' : ['R', 'EN', 'AN'].includes(type) ? 'R' : null
  const pairs = [], stack = []
  for (let i = 0; i < count; i++) {
    if (types[i] !== 'ON') continue
    const char = items[i].char
    if (brackets.has(char)) { if (stack.length === 63) break; stack.push({ char, i }) }
    else if (closing.has(char)) {
      const match = stack.findLastIndex(entry => brackets.get(entry.char) === char)
      if (match >= 0) { pairs.push([stack[match].i, i]); stack.length = match }
    }
  }
  for (const [open, close] of pairs.sort((a, b) => a[0] - b[0])) {
    const inside = new Set(types.slice(open + 1, close).map(strength).filter(Boolean))
    let type = null
    if (inside.has(start)) type = start
    else if (inside.size) {
      let i = open - 1
      while (i >= 0 && !strength(types[i])) i--
      type = i < 0 ? start : strength(types[i])
    }
    if (!type) continue
    for (const at of [open, close]) {
      types[at] = type
      for (let i = at + 1; i < count && items[i].type === 'NSM'; i++) types[i] = type
    }
  }
  for (let i = 0; i < count;) {
    if (strength(types[i])) { i++; continue }
    let end = i
    while (end < count && !strength(types[end])) end++
    const before = i ? strength(types[i - 1]) : start, after = end < count ? strength(types[end]) : start
    types.fill(before === after ? before : start, i, end)
    i = end
  }
  return types.map(type => base % 2 ? (type === 'R' ? base : base + 1) : type === 'R' ? base + 1 : type === 'L' ? base : base + 2)
}

// One level per UTF-16 unit of the block. A line break ends a paragraph.
export function bidiLevels(text, direction) {
  const base = direction === 'rtl' ? 1 : 0, levels = new Uint8Array(text.length).fill(base)
  let items = []
  const flush = end => {
    if (!items.length) return
    const resolved = resolveParagraph(items, base)
    items.forEach((item, i) => levels.fill(resolved[i], item.index, items[i + 1]?.index ?? end))
    items = []
  }
  let index = 0
  for (const char of text) {
    if (/[\n\r\x1c-\x1e\x85\u2029]/u.test(char)) flush(index)
    else { const type = bidiClass(char); if (type !== 'BN') items.push({ type, char, index }) }
    index += char.length
  }
  flush(text.length)
  return levels
}

// Rules L1 and L2 for one line: runs of equal level from left to right.
export function visualOrder(text, levels, direction, start, end) {
  const base = direction === 'rtl' ? 1 : 0, line = levels.slice(start, end)
  let reset = true
  for (let i = end - 1; i >= start; i--) {
    const type = bidiClass(text[i])
    if (type === 'S') { reset = true; line[i - start] = base }
    else if (type === 'WS' || type === 'BN') { if (reset) line[i - start] = base }
    else reset = false
  }
  const runs = []
  for (let i = 0; i < line.length; i++) {
    const previous = runs.at(-1)
    if (previous?.level === line[i]) previous.end = start + i + 1
    else runs.push({ start: start + i, end: start + i + 1, level: line[i] })
  }
  for (let level = Math.max(0, ...runs.map(run => run.level)); level > 0; level--) {
    for (let i = 0; i < runs.length;) {
      if (runs[i].level < level) { i++; continue }
      let stop = i
      while (stop < runs.length && runs[stop].level >= level) stop++
      runs.splice(i, stop - i, ...runs.slice(i, stop).reverse())
      i = stop
    }
  }
  return runs.map(run => ({ start: run.start, end: run.end, rtl: run.level % 2 === 1 }))
}
