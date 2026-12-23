import { PLACE, PLACES, placed } from './page-places.js'

// The words of a generated page that a person may edit, and the page's file with what was written in them (#876). An
// element's own words are its author's when they are, one after the other, those its file says: a script may have moved
// the element, styled it, put parts of its own in it, or wrapped its words in them (a title that comes in letter by
// letter). Any others the page made itself. What is saved is the author's file, letter for letter, with only what was
// changed put where it is written.
const EDGE = 'hicanvas-at:', BREAK = '<br>'
const ESCAPED = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '\u00a0': '&nbsp;' }
const isSpace = item => typeof item === 'string' && /^[ \t\n\r\f\u00a0]$/.test(item)
// Of these, several in a row show as one, and none at a line's start or end, unless their element keeps them.
const folds = item => item !== '\u00a0' && isSpace(item)
const edge = node => node?.nodeType === 8 && node.data.startsWith(EDGE) ? +node.data.slice(EDGE.length) : null
const lastEdge = node => { while (node.lastChild) node = node.lastChild; return edge(node) }

// The file as the browser reads it without running it, with where each piece of its markup starts and ends in between.
// `written(place)`: what the element there says itself, in order: words, parts (`place`), and what shows nothing (a
// comment, a tag that closes nothing). Null when the browser put something elsewhere than it is written.
function readFile(document, source) {
  const text = placed(source, place => `<!--${EDGE}${place}-->`).replace(/^\uFEFF/, '')
  const file = new document.defaultView.DOMParser().parseFromString(text, 'text/html'), authored = new Map()
  for (const element of file.querySelectorAll(`[${PLACE}]`)) {
    const place = +element.getAttribute(PLACE)
    authored.set(place, authored.has(place) ? null : element)
  }
  function written(place) {
    const element = authored.get(place), pieces = []
    if (!element) return null
    const start = edge(element.firstChild)
    let from = null, last = start
    for (const node of element.childNodes) {
      const here = edge(node), its = node.nodeType === 1 ? node.getAttribute(PLACE) : null
      if (here !== null) {
        if (here < last) return null
        if (from !== null && here > from) pieces.push({ from, to: here })
        from = last = here
        continue
      }
      const begins = its === null ? from : +its, ends = edge(node.nextSibling) ?? (its === null ? null : lastEdge(node))
      if (begins === null || ends === null || begins < last) return null
      pieces.push({ from: begins, to: ends, ...its !== null && { place: begins }, ...node.nodeType === 3 && { words: node.data } })
      from = null
      last = ends
    }
    // The browser leaves out a new line right after <pre>.
    if (element.localName === 'pre' && pieces[0]?.words?.startsWith('\n')) {
      const end = pieces[0].from + (source.startsWith('\r\n', pieces[0].from) ? 2 : 1)
      pieces.splice(0, 1, { from: pieces[0].from, to: end }, { ...pieces[0], from: end, words: pieces[0].words.slice(1) })
    }
    return { start, pieces }
  }
  return { file, authored, written }
}

export function readPageWords(document, source) {
  const { at = new WeakMap(), rewritten = new WeakSet(), stop } = document[Symbol.for(PLACES)] ?? {}
  stop?.()
  const { file, authored, written } = readFile(document, source), box = file.createElement('div')
  const shown = html => { box.innerHTML = html; return box.textContent }
  const newline = source.includes('\r\n') ? '\r\n' : '\n'
  // Of each element that can be edited: what stood in it, each with where it is written (`old`), what a person left there
  // (`now`), and which of the old each of these is (`refs`, -1 for what is new).
  const records = new Map()
  // The parts in them that the page made or changed, and its parts that the author's words are in; where each is written.
  const islands = new Set(), wraps = new WeakSet(), ranges = new Map()

  // The characters of a piece's words, each with where it is written; `inner`, not the first of several written as one.
  function spelled({ from, to, words }) {
    const units = []
    let place = from
    for (const [spelling] of source.slice(from, to).matchAll(/&#?\w+;?|\r\n?|[^]/g)) {
      const shows = spelling[0] === '\r' ? '\n' : spelling.length > 1 ? shown(spelling) : spelling
      // Of `&copy2026`, or a lone & with letters after it, these are written as they are.
      let plain = 0
      while (spelling[0] === '&' && plain < shows.length && spelling.at(-1 - plain) === shows.at(-1 - plain)) plain++
      const start = place, end = place + spelling.length - plain
      for (let n = 0; n < shows.length - plain; n++) units.push({ is: shows[n], from: n ? end : start, to: end, inner: n > 0 })
      for (let n = plain; n > 0; n--) units.push({ is: shows.at(-n), from: end + plain - n, to: end + plain - n + 1, inner: false })
      place += spelling.length
    }
    if (units.map(({ is }) => is).join('') === words) return units
    return words.split('').map((is, n) => ({ is, from: n ? to : from, to, inner: n > 0 }))
  }

  const partsOf = element => [...element.children].flatMap(child => at.has(child) ? [child] : partsOf(child))
  // Goes through what stands in an element beside what is written there, spaces being as good as any others: what stands,
  // each with where it is written, or null when the words are others. A part the page made is seen through when the next
  // words written are in it. Any other is an island, in the place of a part of the author's when one is gone from there.
  function follow(element, { start, pieces }) {
    const standing = new Map(partsOf(element).map(part => [at.get(part), part])), old = []
    const units = pieces.flatMap(piece => piece.words !== undefined ? spelled(piece)
      : piece.place !== undefined ? [{ ...piece, is: standing.get(piece.place) }] : [])
    const mine = new Set(units.map(({ is }) => is))
    let next = 0, end = start
    const take = (is, { from, to, inner } = { from: end, to: end }) => { old.push({ is, from, to, inner }); end = to }
    const isSpaced = () => !old.length || isSpace(old.at(-1).is)
    const pass = () => {
      for (; next < units.length; next++) {
        if (isSpace(units[next].is) && isSpaced()) { if (old.length) old.at(-1).to = end = units[next].to } else if (units[next].is !== undefined) return
      }
    }
    const step = item => {
      while (next < units.length && units[next].is === undefined) next++
      if (isSpace(item)) {
        if (isSpace(units[next]?.is)) take(item, units[next++]); else if (isSpaced() || next === units.length) take(item); else return false
        return true
      }
      pass()
      if (units[next]?.is !== item) return false
      take(item, units[next++])
      return true
    }
    const through = node => {
      if (node.nodeType === 3) return node.data.split('').every(step)
      if (node.nodeType !== 1) return true
      if (mine.has(node)) return step(node)
      const before = { next, end, length: old.length, last: old.at(-1)?.to }
      if (!at.has(node) && node.localName !== 'svg' && node.textContent && [...node.childNodes].every(through)) wraps.add(node)
      else {
        ({ next, end } = before)
        old.length = before.length
        if (old.length) old.at(-1).to = before.last
        islands.add(node)
        take(node, next < units.length && units[next].is === undefined && !at.has(node) ? units[next++] : undefined)
      }
      return true
    }
    const isAll = [...element.childNodes].every(through) && units.slice(next).every(({ is }) => is === undefined || isSpace(is))
    return isAll ? old : null
  }

  // An element's tags, without what this editing and the marks have put on it; two are not to have one name.
  function tagsOf(node) {
    const copy = node.cloneNode(false)
    for (const name of copy.getAttributeNames()) if (name === 'id' || name === PLACE || name.startsWith('data-cowart-dom-editor')) copy.removeAttribute(name)
    return copy.outerHTML.match(/^([^]*?)(<\/[^<>]*>)?$/)
  }
  // The author's part of an element that the browser has made `node` of, to break its words in two: a list item, a link.
  // The first may be gone later. A <div> is more likely a line of the browser's own, unless it stands beside the author's.
  const twins = new WeakMap()
  function sourceOf(node, element) {
    if (!twins.has(node)) {
      const [, opening] = tagsOf(node), near = opening === '<div>' ? node.parentNode.children : element.querySelectorAll(node.localName)
      const isTwin = other => at.has(other) && other.localName === node.localName && tagsOf(other)[1] === opening
      twins.set(node, authored.get(at.get([...near].find(isTwin))))
    }
    return twins.get(node)
  }
  const styleOf = element => document.defaultView.getComputedStyle(element)
  const keepsSpaces = element => !/^(?:normal|nowrap)$/.test(styleOf(element).whiteSpace)
  const isBlock = item => item?.isBlock ?? (item?.nodeType === 1 && !/^(?:inline|contents|none)/.test(styleOf(item).display))
  // Whether what comes after it is on a line of its own.
  const endsLine = item => isBlock(item) || item?.html === BREAK || item?.localName === 'br'
  // What stands in an element itself: its characters, the parts in it, and what a person put there, written out (`html`;
  // `tag`: one that opens, 1, or closes, -1). `rich`: in what the author made editable, its tags are kept; elsewhere
  // it can only be lines, or more of the author's paragraphs. (The browser leaves out a new line right after <pre>.)
  // `caret` (a node and an offset in it) is told how many of them stand before it (`place`), when it is among them.
  function stand(element, { rich, exact }, caret = {}) {
    const items = []
    // The last that shows, and whether its line is over: what shows next is on another. Tags in a line are not looked at,
    // nor the spaces at its ends.
    let last, isOver = false
    const isOpen = () => last !== undefined && !endsLine(last) && !(exact && last === '\n')
    const isSilent = item => folds(item) ? !exact : item.tag < 0 && !item.isBlock
    const add = item => {
      if (!isSilent(item)) {
        if (isOver && !isBlock(item)) items.push(last = { html: BREAK })
        isOver = false
        if (item.tag === undefined || item.isBlock) last = item
      }
      items.push(item)
    }
    const pass = (node, offset) => { if (node === caret.node && offset === caret.offset) caret.place = items.length }
    // `isKept`: spaces and new lines that the browser brought here with their look, from where each of them shows.
    const through = (parent, isKept) => {
      let offset = 0
      for (const node of parent.childNodes) {
        pass(parent, offset++)
        if (node.nodeType === 3) {
          for (let n = 0; n < node.data.length; n++) {
            const char = node.data[n]
            pass(node, n)
            add(!isKept || !isSpace(char) ? char : char === '\n' ? { html: BREAK } : '\u00a0')
          }
          pass(node, node.data.length)
        } else if (node.nodeType !== 1) continue
        else if (at.has(node) || islands.has(node)) add(node)
        else if (wraps.has(node)) through(node)
        else if (node.localName === 'br') add({ html: BREAK })
        else {
          const tags = rich ? node : sourceOf(node, element)
          if (tags) {
            const [, opening, closing] = tagsOf(tags), its = { isBlock: isBlock(node) }
            const blank = node.localName === 'pre' && node.textContent[0] === '\n' ? newline : ''
            add({ ...its, html: opening + blank, tag: 1 })
            through(node)
            if (closing) add({ ...its, html: closing, tag: -1 })
          } else if (['div', 'p'].includes(node.localName)) {
            // A line of its own; an empty one is the <br> that stands in it.
            isOver = isOpen()
            through(node, isKept)
            isOver = isOpen()
          } else through(node, !exact && keepsSpaces(node))
        }
      }
      pass(parent, offset)
    }
    through(element)
    return items
  }
  // Where runs of spaces show as one, the browser changes those beside what is typed as it likes.
  const alike = ({ exact }, one, other) => one === other || !exact && isSpace(one) && isSpace(other) || one?.html !== undefined && one.html === other?.html
  const isOther = (element, record = records.get(element)) => {
    const now = stand(element, record)
    return now.length !== record.now.length || now.some((item, n) => !alike(record, item, record.now[n]))
  }
  const isEdited = ({ old, refs }) => refs.length !== old.length || refs.some((ref, n) => ref !== n)
  const inside = element => [...records.keys()].filter(other => element.contains(other))

  // All that the file says apart from its words: what its scripts could put in their place again.
  let aside = null
  const isAside = words => (aside ??= [...file.querySelectorAll('*')].flatMap(element =>
    [...element.attributes].map(({ value }) => value).concat(element.localName === 'script' ? element.text : [])).join('\n')).includes(words)

  function open(element, rich) {
    if (records.has(element)) {
      const known = inside(element)
      if (!known.some(other => isOther(other))) return true
      // The page has changed it since: read anew, unless a person wrote in it.
      if (known.some(other => isEdited(records.get(other)))) return false
      for (const other of known) records.delete(other)
    }
    for (const island of islands) if (island !== element && element.contains(island)) islands.delete(island)
    const said = written(at.get(element)), old = said && follow(element, said)
    if (!old) return false
    const own = said.pieces.flatMap(({ words = '' }) => words.trim() || [])
    if (rewritten.has(element) && own.length && own.every(isAside)) return false
    const parts = old.filter(({ is }) => typeof is !== 'string'), places = new Set(parts.map(({ from }) => from))
    for (const { is, from, to } of parts) ranges.set(is, { from, to })
    records.set(element, {
      start: said.start, hidden: said.pieces.filter(({ words, from }) => words === undefined && !places.has(from)), rich,
      exact: keepsSpaces(element),
      old, now: old.map(({ is }) => is), refs: old.map((_, n) => n),
    })
    for (const { is } of parts) if (!islands.has(is) && !open(is, rich)) islands.add(is)
    return true
  }

  // The elements whose own content was changed since this was last looked at, by a person or by the page.
  const touched = new Set()
  const note = changes => {
    for (const { target } of records.size ? changes : []) {
      let element = target
      while (element && !records.has(element)) element = element.parentNode
      if (element) touched.add(element)
    }
  }
  const observer = new document.defaultView.MutationObserver(note)
  observer.observe(document, { childList: true, characterData: true, subtree: true })
  function look(element) {
    note(observer.takeRecords())
    const found = [...touched].filter(other => element.contains(other))
    touched.clear()
    return found
  }
  // Takes down what a person left in an element: all but one stretch of it is what it was. That stretch ends at the
  // caret, when it is there: of a space beside another only the caret says which is new. `typed`: how much was just typed.
  function read(element, { typed, ...end }) {
    const record = records.get(element), { now, refs } = record, caret = { ...end }, next = stand(element, record, caret)
    if (!typed && now.length === next.length && next.every((item, n) => alike(record, now[n], item))) return false
    const most = Math.min(now.length, next.length), { place } = caret
    let head = 0, tail = 0
    const goBack = limit => { while (tail < limit && alike(record, now.at(-1 - tail), next.at(-1 - tail))) tail++ }
    if (place !== undefined) goBack(Math.min(most, next.length - place))
    const before = place === undefined ? most : Math.min(most - tail, place - typed)
    while (head < before && alike(record, now[head], next[head])) head++
    if (place === undefined) goBack(most - head)
    record.now = next
    record.refs = [...refs.slice(0, head), ...next.slice(head, next.length - tail).fill(-1), ...refs.slice(refs.length - tail)]
    return true
  }

  // `refs`, put right for spaces. Of the author's in a row one shows, and none where a line starts or ends; beside what is
  // typed the browser lets all of them show, or leaves one. So a row is the author's, whole, where most of it stands, and
  // a space that shows beside it or elsewhere a person typed.
  function spaced({ old, now }, refs, isLineEdge) {
    const right = [...refs], stands = new Map(refs.map((ref, n) => [ref, n]))
    const isHard = n => now[n] === '\u00a0'
    // A row that ends a line does not show either, unless it is all there is.
    const shows = row => {
      const [starts, ends] = [now[row[0] - 1], now[row.at(-1) + 1]].map(isLineEdge)
      return row.some(isHard) ? starts || !ends : !starts && !ends
    }
    for (let first = 0, last; first < old.length; first = last + 1) {
      last = first
      if (!folds(old[first].is)) continue
      while (folds(old[last + 1]?.is)) last++
      const isIn = n => isSpace(now[n]) && (refs[n] < 0 || first <= refs[n] && refs[n] <= last), rows = []
      for (let ref = first; ref <= last; ref++) {
        let n = stands.get(ref)
        if (n === undefined || rows.at(-1)?.includes(n)) continue
        while (isIn(n - 1)) n--
        const row = []
        for (; isIn(n); n++) row.push(n)
        rows.push(row)
      }
      const most = last + 1 - first, isUnseen = isLineEdge(old[first - 1]?.is) || isLineEdge(old[last + 1]?.is)
      const [own] = rows.filter(row => !isUnseen || !shows(row)).sort((one, other) => other.length - one.length)
      for (const row of rows) {
        const isOneLeft = !isUnseen && row.length < most && row.some(isHard), kept = row !== own ? 0 : isOneLeft ? 1 : most
        row.forEach((n, k) => { right[n] = k < kept ? first + k : -1 })
      }
    }
    return right
  }

  // What to put in the file for an element, from `from` to `to`, for each stretch that is not what it was: `text`, and
  // where the parts that came there from elsewhere are written.
  function changes(element, record) {
    const { old, now, exact } = record
    let refs = record.refs
    function* stretches() {
      let start = 0, begin = 0
      for (let n = 0; n <= now.length; n++) {
        const ref = n < now.length ? refs[n] : old.length
        if (ref < 0) continue
        if (ref > start || n > begin) yield { start, stop: ref, begin, end: n }
        start = ref + 1
        begin = n + 1
      }
    }
    // What was taken out and put back is what it was: the parts first, then the words beside what stayed.
    refs = refs.map((ref, n) => ref < 0 && typeof now[n] !== 'string' ? old.findIndex(({ is }) => is === now[n]) : ref)
    let least = -1
    refs = refs.map(ref => ref > least ? least = ref : -1)
    for (const { start, stop, begin, end } of [...stretches()]) {
      const most = Math.min(stop - start, end - begin)
      let head = 0, tail = 0
      for (; head < most && alike(record, old[start + head].is, now[begin + head]); head++) refs[begin + head] = start + head
      for (; tail < most - head && alike(record, old[stop - 1 - tail].is, now[end - 1 - tail]); tail++) refs[end - 1 - tail] = stop - 1 - tail
    }
    // Characters written as one stay together.
    const isWhole = (ref, n) => {
      let first = ref
      while (old[first].inner) first--
      for (let other = first; other === first || old[other]?.inner; other++) if (refs[n + other - ref] !== other) return false
      return true
    }
    refs = refs.map((ref, n) => ref >= 0 && isWhole(ref, n) ? ref : -1)
    const isLineEdge = item => item === undefined ? !/^(?:inline|contents)$/.test(styleOf(element).display) : endsLine(item)
    if (!exact) refs = spaced(record, refs, isLineEdge)
    // Those of the author's spaces that do not show the browser may drop: a person, who does not see them, cannot.
    const isQuiet = ({ is } = {}) => folds(is) || isLineEdge(is)
    return [...stretches()].map(({ start, stop, begin, end }) => {
      if (!exact && isQuiet(old[stop])) while (stop > start && folds(old[stop - 1].is)) stop--
      if (!exact && isQuiet(old[start - 1])) while (start < stop && folds(old[start].is)) start++
      const before = old[start - 1], next = old[stop], items = now.slice(begin, end)
      let from = old[start]?.from ?? before?.to ?? record.start
      if (start === stop) from = before?.to ?? next?.from ?? record.start
      const to = start < stop ? old[stop - 1].to : from
      // Beside a space of the author's another would not show.
      if (!exact && isSpace(before?.is)) for (let n = 0; isSpace(items[n]); n++) items[n] = '\u00a0'
      if (!exact && isSpace(next?.is)) for (let n = items.length - 1; isSpace(items[n]); n--) items[n] = '\u00a0'
      const text = record.hidden.filter(piece => piece.from >= from && piece.to <= to).map(piece => source.slice(piece.from, piece.to))
        .concat(items.map(item => item === '\n' || exact && item.html === BREAK ? newline
          : ESCAPED[item] ?? item.html ?? (typeof item === 'string' ? item : ranges.get(item) ?? '')))
      const isBlankFirst = element.localName === 'pre' && from === record.start && /^\r?\n/.test(text.length ? text[0] : source.slice(to, to + 2))
      if (isBlankFirst) text.unshift(newline)
      // An & or a < that the author left bare may read as something else beside other words: it is spelled out then.
      const bare = source.slice(Math.max(0, from - 40), from).match(/(?:&#?\w*|<)$/)?.[0] ?? ''
      const after = text.filter(piece => typeof piece === 'string').join('') + source.slice(to, to + 40)
      if (bare && shown(bare + after) !== shown(bare) + shown(after)) {
        from -= bare.length
        text.unshift(shown(bare).replace(/[&<>]/g, char => ESCAPED[char]))
      }
      return { place: at.get(element), from, to, text }
    })
  }

  // The file to be saved, read again: each element that was written in must say there what it says on the page.
  function isRight(out, done, edited) {
    const again = readFile(document, out)
    const moved = place => done.reduce((sum, { from, to, length }) => to <= place ? sum + length - (to - from) : sum, place)
    return edited.every(([element, { old, now, rich }]) => {
      const parts = new Map(old.filter(({ is, from, to }) => typeof is !== 'string' && from < to).map(({ is, from }) => [is, moved(from)]))
      let depth = 0
      const says = now.flatMap(item => {
        depth += item.tag ?? 0
        if (depth || isSpace(item) || item.html !== undefined) return []
        // One that came there from elsewhere is not where it was; one that nothing is known of cannot be saved.
        return typeof item === 'string' ? item : ranges.has(item) ? parts.get(item) ?? [] : null
      })
      const stands = again.written(moved(at.get(element)))?.pieces
        .flatMap(({ words, place }) => words?.split('').filter(char => !isSpace(char)) ?? (says.includes(place) ? place : []))
      return rich || JSON.stringify(stands) === JSON.stringify(says)
    })
  }

  return {
    // Whether an element has words of its own in the file, and whether the page made it.
    says: element => written(at.get(element))?.pieces.some(({ words = '' }) => words.trim()) === true,
    isMade: element => !at.has(element),
    // The element to make editable for a press on `target`, or null where the page made the words itself. `region`: the
    // part around it that the author made editable.
    host(target, region) {
      let element = region ?? target
      while (element && !at.has(element)) element = element.parentElement
      if (!element || !open(element, Boolean(region))) return null
      for (let part = target; part !== element; part = part.parentElement) if (islands.has(part)) return null
      return element
    },
    islands: element => [...islands].filter(island => element.contains(island)),
    // Before something is written in an element: whether the page has changed what is there since.
    isChanged: element => look(element).some(other => isOther(other)),
    // Once it is written: takes it down, and says whether anything was. `inputType` and `data` are the event's.
    accept(element, { inputType, data } = {}) {
      const selection = document.getSelection(), range = selection?.rangeCount ? selection.getRangeAt(0) : null
      const caret = { node: range?.endContainer, offset: range?.endOffset, typed: inputType === 'insertText' && data ? data.length : 0 }
      return look(element).filter(other => read(other, caret)).length > 0
    },
    // The page's file as it is to be saved, or null when it would not say what the page does.
    write() {
      const edited = [...records].filter(([, record]) => isEdited(record))
      // In the order they are written; at one place, what goes in there before what is taken out from there on.
      const all = edited.flatMap(entry => changes(...entry)).sort((one, other) => one.from - other.from || one.to - other.to || other.place - one.place)
      const isIn = (place, { from, to }) => from <= place && place < to
      // A stretch of the file as it is to be. What was written in a part that was then taken out goes with it.
      const render = (range, done = []) => {
        const here = all.filter(({ place }) => isIn(place, range))
        let out = '', end = range.from
        for (const { place, from, to, text } of here) {
          if (here.some(other => isIn(place, other))) continue
          const put = text.map(piece => typeof piece === 'string' ? piece : render(piece)).join('')
          out += source.slice(end, from) + put
          end = to
          done.push({ from, to, length: put.length })
        }
        return out + source.slice(end, range.to)
      }
      const done = [], out = render({ from: 0, to: source.length }, done)
      return isRight(out, done, edited.filter(([element]) => !done.some(change => isIn(at.get(element), change)))) ? out : null
    },
  }
}
