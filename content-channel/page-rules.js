// The stylesheets of a page that is shown larger than it was laid out (./sharp.js): what in them asks for a layer,
// said another way where it stands, and put back word for word.
//
// A @keyframes is said flat (./flat-motion.js) in the rule itself, for all who move by it at once. Setting the frames
// of each animation by script would not do: WebKit tells them wrong (27.2, 2026-12-23: one with a var() or an easing
// of its own is told as the element's own transform), and once set they follow the size of the page no more.
import { MOVED, calmHint, flatFrames, plane } from './flat-motion.js'

const TURNED = /3d\(|translatez|scalez|rotate[xyz]\(/i, HINTED = new RegExp(`will-change|${TURNED.source}`, 'i')
// What may need a layer or scroll whatever is done: where to look for it (./sharp.js looks).
const DEPTH = String.raw`3d\(|translatez|rotate[xy]\(|perspective\(`
export const SUSPECT = new RegExp(String.raw`backdrop-filter|position:\s*(?:-webkit-)?(?:fixed|sticky)|overflow[-xy]*:[^;]*(?:auto|scroll)|${DEPTH}`, 'i')
const EASING = 'animation-timing-function'

// What only asks for a layer in a rule or in a style attribute, said another way; returns what unsay() needs.
export function sayFlat(style) {
  const undo = []
  for (const [name, say] of [['will-change', calmHint], ['transform', plane]]) {
    const was = style.getPropertyValue(name), now = was && say(was)
    if (!now || now === was) continue
    const priority = style.getPropertyPriority(name)
    style.setProperty(name, now, priority)
    undo.push({ name, was, priority, ours: style.getPropertyValue(name) })
  }
  return undo
}
// Only what still stands as it was left: what the page has said since is its own.
export function unsay(style, undo) {
  for (const { name, was, priority, ours } of undo) if (style.getPropertyValue(name) === ours) style.setProperty(name, was, priority)
}

export const deepStyled = ({ style }) => /3d|[xyz]\(/i.test(style?.transform)

// Style attributes that ask for a layer. The first time its text is kept, to be given back letter for letter; a script
// that writes it again and again has long had it spelled by the engine.
export function createInlineRules() {
  const said = new Map()
  function say(element) {
    const { style } = element
    if (!style || !(style.willChange || deepStyled(element))) return
    const text = element.getAttribute('style'), undo = sayFlat(style), earlier = said.get(element)
    if (undo.length) said.set(element, { text: earlier ? null : text, ours: element.getAttribute('style'), undo: [...earlier?.undo ?? [], ...undo] })
  }
  return {
    say,
    // This one and all in it.
    sayIn(node) {
      if (node.nodeType !== 1) return
      for (const element of [node, ...node.querySelectorAll('[style]')]) say(element)
    },
    // Those said otherwise.
    elements: () => [...said.keys()],
    unsay() {
      for (const [element, { text, ours, undo }] of said) {
        if (text !== null && element.getAttribute('style') === ours) element.setAttribute('style', text)
        else unsay(element.style, undo.reverse())
      }
      said.clear()
    },
  }
}

// One way of moving: the frames of a @keyframes, or of an animation made by script. `flat`: what they are said flat
// (./flat-motion.js flatFrames()), null where they cannot be; with `closed` set, with closed ends. `say()` has those
// who move by it move by the flat properties, `back()` as the page has it. The animations go on by either. `shared`: whether
// others may come to move by it.
function wayOf(frames, composites, deep, shared, sayFlat, sayGiven) {
  const cannot = deep || frames.some(({ offset }) => Number.isNaN(offset)), flats = new Map()
  let said = false
  return {
    moves: deep || frames.some(frame => MOVED.some(name => frame[name] !== undefined)),
    composites, shared, closed: false,
    get flat() {
      if (!flats.has(this.closed)) flats.set(this.closed, cannot ? null : flatFrames(frames, this.closed))
      return flats.get(this.closed)
    },
    say() { sayFlat(this.flat.frames); said = true },
    back() { if (said) sayGiven(); said = false },
  }
}
function keyframesWay(rule, scratch) {
  const given = [...rule.cssRules].map(one => one.cssText), frames = [], composites = []
  let deep = false
  for (const { keyText, style } of rule.cssRules) {
    const easing = style.getPropertyValue(EASING), moved = {}
    scratch.cssText = style.cssText
    for (const name of MOVED) {
      if (style.getPropertyValue(name)) moved[name] = style.getPropertyValue(name)
      scratch.removeProperty(name)
    }
    scratch.removeProperty(EASING)
    const rest = scratch.cssText
    deep ||= /backdrop-filter/.test(rest)
    composites.push(style.getPropertyValue('animation-composition') || 'replace')
    for (const key of keyText.split(',')) frames.push({ key, offset: parseFloat(key) / 100, easing, rest, ...moved })
  }
  frames.sort((one, other) => one.offset - other.offset)
  // Of two that say the same at the same moment, the later holds.
  frames.forEach((frame, i) => {
    const later = frames.slice(i + 1).filter(other => other.offset === frame.offset)
    for (const name of MOVED) if (later.some(other => other[name] !== undefined)) delete frame[name]
  })
  const textOf = ({ key, offset, easing, rest = '', ...moved }) => {
    const own = Object.entries({ ...easing && { [EASING]: easing }, ...moved }).map(([name, value]) => `${name}:${value};`).join('')
    return `${key ?? `${offset * 100}%`}{${rest}${own}}`
  }
  function write(texts) {
    // By a moment all of them have by then: one told by its own is not always found.
    for (const one of rule.cssRules) one.keyText = '0%'
    for (let i = rule.cssRules.length; i--;) rule.deleteRule('0%')
    for (const text of texts) rule.appendRule(text)
  }
  return wayOf(frames, composites, deep, true, flat => write(flat.map(textOf)), () => write(given))
}

const rulesOf = sheet => { try { return sheet?.cssRules ?? [] } catch { return null } }

// `ours`: the sheets that are not the page's.
export function createPageRules(host, ...ours) {
  const { document } = host, { style: scratch } = document.createElement('i')
  let read = [], hinted = [], undo = [], named = new Map(), ways = new Map()
  const now = () => [...document.styleSheets, ...document.adoptedStyleSheets].filter(sheet => !ours.includes(sheet))
    .flatMap(sheet => [sheet, rulesOf(sheet)?.length])
  function scan(rules, parent, found) {
    for (const rule of rules) {
      if (rule.media?.mediaText && !host.matchMedia(rule.media.mediaText).matches) continue
      if (rule instanceof host.CSSKeyframesRule) { named.set(rule.name, rule); continue }
      const own = rule.selectorText, selector = own && parent ? '*' : own || parent
      for (const [, name] of (own ?? '').matchAll(/\[\s*([\w-]+)/g)) found.attributes.add(name)
      if (rule.style && selector) {
        if (SUSPECT.test(rule.style.cssText)) found.suspects.push(selector)
        if (HINTED.test(rule.style.cssText)) hinted.push(rule.style)
        if (TURNED.test(rule.style.transform)) found.turned.push(selector)
      }
      scan(rulesOf(rule.styleSheet ?? rule) ?? [], rule.styleSheet ? '' : selector, found)
    }
  }
  return {
    // Whether the page has other rules than when they were read.
    changed() {
      const sheets = now()
      return sheets.length !== read.length || sheets.some((one, i) => one !== read[i])
    },
    // Reads them: where to look for what needs a layer and whose `transform` sayFlat() says in other words (selectors),
    // and which attributes a rule may hang on.
    read() {
      const found = { suspects: [], turned: [], attributes: new Set() }
      hinted = []; named = new Map(); ways = new Map(); read = now()
      for (const sheet of read.filter(one => typeof one === 'object')) {
        const rules = rulesOf(sheet)
        // One that may not be read: anything may be in it.
        if (rules) scan(rules, '', found)
        else found.suspects.push('*')
      }
      return found
    },
    // The @keyframes of this name, null where the page has none that can be read.
    keyframes(name) {
      if (!ways.has(name)) ways.set(name, named.has(name) ? keyframesWay(named.get(name), scratch) : null)
      return ways.get(name)
    },
    sayFlat() { undo = hinted.map(style => [style, sayFlat(style)]) },
    // All but the @keyframes, which each go back by themselves.
    unsay() { for (const [style, own] of undo.splice(0)) unsay(style, own) },
  }
}

// An animation made by script has frames of its own, and tells them truly. `write(frames)`: gives it others.
export function scriptedWay(effect, write) {
  const told = effect.getKeyframes(), given = told.map(({ computedOffset, ...frame }) => frame)
  const frames = told.map(({ computedOffset, ...frame }) => ({ ...frame, offset: computedOffset }))
  const deep = frames.some(frame => frame.backdropFilter !== undefined || frame.webkitBackdropFilter !== undefined)
  return wayOf(frames, frames.map(frame => frame.composite), deep, false, write, () => write(given))
}
