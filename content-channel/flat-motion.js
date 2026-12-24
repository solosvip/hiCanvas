// How what moves is written so that the engine gives it no layer of its own (./sharp.js says why). A property that
// makes a layer while it is animated is no longer animated itself: a registered custom property of the same type is,
// and the property reads it. Only words are changed here; what is on the page is changed by those who ask.

const PREFIX = '--hicanvas-'
export const MOVED = ['opacity', 'translate', 'rotate', 'scale', 'transform', 'filter']
const nought = text => parseFloat(text) === 0
const single = text => parseFloat(text) === 1
const bare = text => /^(?:none|initial|unset)$/.test(text)

// `text` cut where `mark` stands outside brackets.
function cut(text, mark) {
  const parts = ['']
  let depth = 0
  for (const sign of text) {
    if (sign === '(') depth++
    if (sign === ')') depth--
    if (depth === 0 && mark.test(sign)) parts.push('')
    else parts[parts.length - 1] += sign
  }
  return parts.map(part => part.trim()).filter(Boolean)
}
const words = text => cut(text, /\s/)

// The functions of a transform or a filter, in order; null where it is said in another way.
function functions(text) {
  const list = []
  let depth = 0, from = 0
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '(') depth++
    if (text[i] !== ')' || --depth) continue
    const open = text.indexOf('(', from)
    list.push({ name: text.slice(from, open).trim().toLowerCase(), args: cut(text.slice(open + 1, i), /,/) })
    from = i + 1
  }
  return bare(text) || list.length && !text.slice(from).trim() ? list : null
}
const written = list => list.map(({ name, args }) => `${name}(${args.join(', ')})`).join(' ')

// The functions with a third dimension, as the flat ones they are where they have no depth.
const turned = angle => ({ name: 'rotate', args: [angle] })
const tipped = ([angle]) => nought(angle) && turned('0deg')
const FLAT = {
  translate3d: ([x, y, z]) => nought(z) && { name: 'translate', args: [x, y] },
  translatez: ([z]) => nought(z) && { name: 'translate', args: ['0px'] },
  scale3d: ([x, y, z]) => single(z) && { name: 'scale', args: [x, y] },
  scalez: ([z]) => single(z) && { name: 'scale', args: ['1'] },
  rotatex: tipped,
  rotatey: tipped,
  rotatez: ([angle]) => turned(angle),
  rotate3d: ([x, y, z, angle]) => nought(x) && nought(y) && parseFloat(z) > 0 && turned(angle),
  matrix3d: m => [2, 3, 6, 7, 8, 9, 11, 14].every(i => nought(m[i])) && single(m[10]) && single(m[15])
    && { name: 'matrix', args: [m[0], m[1], m[4], m[5], m[12], m[13]] },
  perspective: () => false,
  var: () => false,
}
function planeList(text) {
  const list = functions(text)?.map(one => FLAT[one.name] ? FLAT[one.name](one.args) : one)
  return list?.every(Boolean) ? list : null
}
// A transform without its third dimension: as it is where it says none, null where it has one.
export function plane(text) {
  const list = functions(text)?.some(({ name }) => FLAT[name]) ? planeList(text) : text
  return Array.isArray(list) ? written(list) : list
}

// `will-change` without what makes a layer, and with what the page is laid out by: `perspective` stacks and
// contains what is inside it as a transform does, `z-index` stacks only, as opacity does.
const HINTS = { opacity: 'z-index' }
for (const name of ['transform', 'translate', 'rotate', 'scale', 'filter', 'backdrop-filter', '-webkit-backdrop-filter']) HINTS[name] = 'perspective'
export const calmHint = text => text.split(',').map(part => HINTS[part.trim()] ?? part.trim()).join(', ')

// Each property but `transform` and `filter`: the type of the one animated in its place, how `none` is said in it,
// and how a value is; null where it has depth or cannot be told.
const number = text => /^[-+.\d]+(?:e[-+]?\d+)?%$/i.test(text) ? String(parseFloat(text) / 100) : text
const alone = parts => parts.length === 1 && parts[0].startsWith('var(')
const SIMPLE = {
  opacity: { syntax: '<number>', none: '1', say: number },
  translate: { syntax: '<length-percentage>+', none: '0px 0px', say(text) {
    const parts = words(text), [x, y = '0px', z = '0'] = parts
    return nought(z) && !alone(parts) ? `${x} ${y}` : null
  } },
  rotate: { syntax: '<angle>', none: '0deg', say(text) {
    const parts = words(text), angle = parts.find(part => /[a-z(]/i.test(part) && !/^[xyz]$/i.test(part)) ?? null
    return ['', 'z', '0 0 1'].includes(parts.filter(part => part !== angle).join(' ').toLowerCase()) ? angle : null
  } },
  scale: { syntax: '<number>+', none: '1 1', say(text) {
    const parts = words(text), [x, y = x, z = '1'] = parts.map(number)
    return single(z) && !alone(parts) ? `${x} ${y}` : null
  } },
}
const simply = (name, text) => bare(text) ? SIMPLE[name].none : SIMPLE[name].say(text)
function flatSimple(name, at, values) {
  const said = values.map(value => simply(name, value))
  at.forEach((frame, i) => { frame[PREFIX + name] = said[i] })
  return said.includes(null) ? null : {}
}

// `none` meets a list function by function, as those functions doing nothing; a list meets one of another kind as a
// matrix, from where they part. A custom property has no `none`, so it is said as its neighbours' functions doing
// nothing: of two that part, those of the one and then of the other, which all that follow begin with from there on.
const OWN = `${PREFIX}transform`, NOWHERE = 'translate(0px)', EDGE = 1e-5
const still = list => list.map(({ name, args }) => ({
  name, args: name === 'matrix' ? ['1', '0', '0', '1', '0', '0'] : args.map(() => /^scale/.test(name) ? '1' : '0'),
}))
const kind = ({ name }) => /^(?:translate|scale)[xy]$/.test(name) ? name.slice(0, -1) : name
const meet = (one, other) => one.slice(0, other.length).every((item, i) => kind(item) === kind(other[i]))

// `closed`: with ends that nothing is seen of, whatever is below. At its very ends the element shows what is below,
// and doing nothing in its own words only a hair's breadth from there.
function flatTransform(name, at, values, { all, closed }) {
  const lists = values.map(planeList)
  if (lists.includes(null)) return null
  let last = null, begin = []
  const said = lists.map((list, i) => {
    if (list.length) return last = [...begin, ...list]
    const next = lists.slice(i + 1).find(one => one.length)
    if (!last || !next) return still(last ?? next ?? [])
    const after = [...begin, ...next]
    if (meet(last, after)) return still(last.length > after.length ? last : after)
    begin = still(last)
    return last = [...begin, ...still(next)]
  })
  at.forEach((frame, i) => { frame[OWN] = written(said[i]) || NOWHERE })
  const [start, end] = [0, at.length - 1].map((i, side) => {
    const rest = still(said[i]), there = at[i].offset === side
    return { frame: at[i], rest, open: rest.length > 0 && !there, none: rest.length > 0 && there && !lists[i].length }
  })
  if (!closed) {
    const said = which => [start, end].filter(one => one[which]).map(one => one.rest)
    return { asks: said('open'), nones: said('none'), longer: begin.length > 0 && end.open }
  }
  const { easing } = start.none ? start.frame : {}
  const put = (before, frame) => all.splice(all.filter(before).length, 0, frame)
  if (start.open || start.none) put(({ offset }) => offset === 0, { offset: EDGE, ...easing && { easing }, [OWN]: written(start.rest) })
  if (end.open || end.none) put(({ offset }) => offset < 1, { offset: 1 - EDGE, [OWN]: written(end.rest) })
  for (const { none, frame } of [start, end]) if (none) delete frame[OWN]
  return { asks: [], nones: [], closed }
}

// A filter's numbers are each animated by themselves: there is no type for a whole filter.
const NOTHING = { number: '0', length: '0px', angle: '0deg', color: 'transparent' }
const amount = none => ({ slots: ['number'], none: [none], read: ([one = '1']) => [number(one)] })
const FILTERS = {
  blur: { slots: ['length'], none: ['0px'], read: ([size = '0px']) => [size] },
  'hue-rotate': { slots: ['angle'], none: ['0deg'], read: ([angle = '0deg']) => [angle] },
  brightness: amount('1'),
  contrast: amount('1'),
  saturate: amount('1'),
  opacity: amount('1'),
  grayscale: amount('0'),
  invert: amount('0'),
  sepia: amount('0'),
  'drop-shadow': { slots: ['color', 'length', 'length', 'length'], none: ['transparent', '0px', '0px', '0px'], read([text = '']) {
    const parts = words(text), color = parts.find(part => !/^(?:[-+.\d]|calc\()/i.test(part)) ?? 'currentcolor'
    const [x, y, blur = '0px'] = parts.filter(part => part !== color)
    return [color, x, y, blur]
  } },
}
const slotsOf = names => names.flatMap(name => FILTERS[name].slots).map((type, i) => `${PREFIX}${type}-${i}`)
const begins = (names, list) => list.length <= names.length && list.every(({ name }, i) => name === names[i])
function inSlots(names, list) {
  const values = names.flatMap((name, i) => list[i] ? FILTERS[name].read(list[i].args) : FILTERS[name].none)
  return Object.fromEntries(slotsOf(names).map((slot, i) => [slot, values[i]]))
}
function flatFilter(name, at, values) {
  const lists = values.map(functions)
  if (lists.includes(null)) return null
  const names = lists.reduce((long, list) => list.length > long.length ? list : long).map(one => one.name)
  if (names.some(one => !FILTERS[one]) || !lists.every(list => begins(names, list))) return null
  at.forEach((frame, i) => Object.assign(frame, inSlots(names, lists[i])))
  return { names }
}
// The filter as it reads them. An easing past its end must not take a size below nothing, which would undo it all.
function readSlots(names) {
  const slots = slotsOf(names)
  return names.map(name => {
    const own = slots.splice(0, FILTERS[name].slots.length).map(slot => `var(${slot})`), last = own.pop()
    return `${name}(${[...own, name === 'hue-rotate' ? last : `max(${/length/.test(last) ? '0px' : '0'}, ${last})`].join(' ')})`
  }).join(' ')
}

// What reads a property that is animated follows it from frame to frame only once it has come out otherwise by it
// (WebKit 27.2, 2026-12-23): an element that begins to move from what it has would stand still for good. So one more is
// animated, all the way at what the element never has, and read.
const AWAKE = `${PREFIX}number-awake`, WATCH = `${AWAKE}:0;${PREFIX}number-watch:var(${AWAKE});`
const awake = offset => ({ offset, [AWAKE]: '1' })

// How a property reads what is moved in its place. `told`: what flatFrames() tells of it.
const readBy = (name, told) => `${name}:${name === 'filter' ? readSlots(told.names) : `var(${PREFIX}${name})`}!important;`

const WAYS = { transform: flatTransform, filter: flatFilter }
// The frames of one animation said flat, with their offsets and in their order. Returns them and what is to be known
// of each property for underneath(); null where something in them cannot be said flat.
export function flatFrames(frames, closed = false) {
  const all = frames.map(frame => ({ ...frame })), told = {}
  for (const name of MOVED) {
    const at = all.filter(frame => frame[name] !== undefined), values = at.map(frame => frame[name])
    if (!at.length) continue
    for (const frame of at) delete frame[name]
    told[name] = (WAYS[name] ?? flatSimple)(name, at, values, { all, closed })
    if (!told[name]) return null
  }
  return { frames: [awake(0), ...all, awake(1)], told }
}

// What the element itself has, where an animation starts or ends in it: the engine meets it as a matrix, whatever the
// functions (WebKit 27.2, 2026-12-23). Only how far it is moved first stays said in words, as that may hang on its size.
function asMatrix(held, matrixOf) {
  const turned = held.findIndex(({ name }) => !name.startsWith('translate')), moved = turned < 0 ? held : held.slice(0, turned)
  const rest = matrixOf(written(held.slice(moved.length)) || 'none')
  return rest && `${written(moved)} ${rest}`
}
// An animation that does not say how it starts or ends does so in what the element has without it, or in what an
// animation below it shows. `tolds`: the lowest first.
const UNDER = {
  transform(tolds, base, matrixOf) {
    const held = planeList(base), above = i => tolds.slice(i + 1).flatMap(told => told.asks)
    if (!held) return null
    if (held.length) {
      const other = tolds.some((told, i) => told.closed || told.longer || told.nones.some(none => above(i).some(ask => !meet(none, ask))))
      const said = other ? null : tolds.some(told => told.asks.length) ? asMatrix(held, matrixOf) : written(held)
      return said && `${OWN}:${said};${readBy('transform')}`
    }
    // Nothing: said in the words of all that begin or end in it. Where those part, the lowest is to be closed.
    const met = tolds.flatMap((told, i) => [...told.asks, ...above(i).length ? told.nones : []])
    const longest = met.reduce((long, list) => list.length > long.length ? list : long, [])
    if (met.every(list => meet(list, longest))) return `${OWN}:${written(longest) || NOWHERE};${readBy('transform')}`
    return tolds[0].closed ? null : 'close'
  },
  filter(tolds, base) {
    const [{ names }] = tolds, held = functions(base)
    if (!held || !begins(names, held) || tolds.some(told => told.names.join() !== names.join())) return null
    return `${Object.entries(inSlots(names, held)).map(([slot, value]) => `${slot}:${value};`).join('')}${readBy('filter', tolds[0])}`
  },
}
const underSimple = name => (tolds, base) => {
  const said = simply(name, base)
  return said && `${PREFIX}${name}:${said};${readBy(name)}`
}
// What the element itself is to say while it is moved. `stack`: what flatFrames() told of each animation, and its
// `composite`, how it goes with what is below it; `base`: what the element has without them; `matrixOf`: a transform
// in words as a matrix(), null where it cannot be told. 'close' where the lowest one that moves `transform` is to be
// said with closed ends; null where nothing will do.
export function underneath(stack, base, matrixOf) {
  let css = ''
  for (const name of MOVED) {
    const own = stack.filter(({ told }) => told[name])
    if (!own.length) continue
    // Not everything is put together with what is below it as the property itself would be.
    const together = own.filter(({ composite }) => composite !== 'replace')
    if (together.some(({ told, composite }) => composite !== 'add' || !['transform', 'opacity'].includes(name) || told[name].closed)) return null
    const said = (UNDER[name] ?? underSimple(name))(own.map(({ told }) => told[name]), base[name], matrixOf)
    if (!said || said === 'close') return said
    css += said
  }
  return css + WATCH
}

// How CSS.registerProperty is told of a custom property used here.
export function registration(name) {
  const [type] = name.slice(PREFIX.length).split('-')
  if (type === 'transform') return { name, syntax: '<transform-list>', inherits: false, initialValue: NOWHERE }
  const { syntax = `<${type}>`, none = NOTHING[type] } = SIMPLE[type] ?? {}
  return { name, syntax, inherits: false, initialValue: none }
}
export const namesIn = text => new Set(text.match(/--hicanvas-[\w-]+/g))

// The transitions an element has of its own. `covers(name)`: whether a change of this property is passed through.
// `without(names)`: the same transitions but for these, which change from frame to frame while the element is worn
// ours, and would set them off each time: of two entries for one property the later holds.
export function transitionsOf({ transitionProperty, transitionDuration, transitionDelay }) {
  const list = text => cut(text, /,/), own = list(transitionProperty)
  const filled = text => own.map((one, i) => list(text)[i % list(text).length]), spans = filled(transitionDuration), waits = filled(transitionDelay)
  return {
    covers(name) {
      const i = own.findLastIndex(one => one === 'all' || one === name)
      return i >= 0 && parseFloat(spans[i]) + parseFloat(waits[i]) > 0
    },
    without(names) {
      const none = names.map(() => '0s')
      return `transition-property:${[...own, ...names].join()}!important;transition-duration:${[...spans, ...none].join()}!important;`
        + `transition-delay:${[...waits, ...none].join()}!important;`
    },
  }
}

// Whether two filters look the same: `none` is as good as functions that do nothing.
const idle = ({ name, args }) => FILTERS[name]?.read(args).every((value, i) => FILTERS[name].slots[i] === 'color' || value === FILTERS[name].none[i])
export function sameFilter(one, other) {
  const [a, b] = [one, other].map(text => functions(text)?.filter(item => !idle(item)))
  if (!a || !b || a.length !== b.length) return one === other
  return a.every(({ name }, i) => name === b[i].name) && near(numbers(written(a)), numbers(written(b)), .05)
}
export const numbers = text => (String(text).match(/-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? []).map(Number)
export const near = (one, other, by) => one.length === other.length && one.every((value, i) => Math.abs(value - other[i]) <= by)
