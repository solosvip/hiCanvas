// Nobody can scroll a page on the board. While it is shown larger (./sharp.js), what scrolls in it is held, and what stays
// in its place while it scrolls, a header above all, is written another way that looks the same (#930): one that is fixed
// to the window has a layer of its own, and one that sticks gets one as soon as anything else in the page has had one. So
// one that is fixed stands where it is by the document (position:absolute), and one that sticks is moved by as much as it
// is held off its place (position:relative). Where anything in them would be elsewhere by a hair or be cut off, or the
// page scroll further than it did, none is written so, and the page is left as it is.
import { transitionsOf } from './flat-motion.js'
import { ofViewport, suspected } from './layer-needs.js'
import { createWardrobe } from './worn-rules.js'

const STAYS = /fixed|sticky/
const FIXED = 'position:absolute!important;isolation:isolate!important;'
const STUCK = 'position:relative!important;isolation:isolate!important;'
const UNSET = 'top:auto!important;right:auto!important;bottom:auto!important;left:auto!important;'
// What may be set of one: its transitions are to pass over none of it, there or back.
const INSETS = ['top', 'right', 'bottom', 'left', 'width', 'height']
const SET = [...INSETS, 'min-width', 'max-width', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left']
// More elements than this in those that stay are more than is compared.
const MOST = 3000
// A box that says one of these holds what is placed in it.
const HOLDS = ['transform', 'translate', 'rotate', 'scale', 'perspective', 'filter', 'backdropFilter', 'webkitBackdropFilter']

// `outer`: the wardrobe of ./sharp.js, `settle()` that has the style of the page worked out, and `quietly(change)` that
// keeps what moves in place while the sheets say something else. `changed()`: as in ./worn-rules.js.
export function createScrolling(host, outer, changed) {
  const { document } = host, root = document.documentElement, sheet = new host.CSSStyleSheet()
  const own = createWardrobe(document, sheet, changed, 'data-hicanvas-pin')
  const styleOf = element => host.getComputedStyle(element)
  const rectOf = element => { const { x, y, width, height } = element.getBoundingClientRect(); return [x, y, width, height] }
  const same = (one, other) => one.every((value, i) => Math.abs(value - other[i]) < .1)
  const within = element => [element, ...element.querySelectorAll('*')]
  const size = () => { const { scrollWidth, scrollHeight } = document.scrollingElement ?? root; return [scrollWidth, scrollHeight] }
  const sighted = ([x, y, wide, high]) => wide > 0 && high > 0 && x + wide > 0 && y + high > 0 && x < host.innerWidth && y < host.innerHeight
  const inSight = element => within(element).some(one => sighted(rectOf(one)))
  // What was seen of them before anything was moved; how they are written now; those that could not be.
  let before = null, written = null, refused = null

  const shaped = style => HOLDS.some(name => (style[name] || 'none') !== 'none') || /layout|paint|strict|content/.test(style.contain)
  // Whether a box around it holds it: then it is not fixed to the window, and has no layer for that.
  function boxed(element) {
    for (let box = element.parentElement; box; box = box.parentElement) if (shaped(styleOf(box))) return true
    return false
  }
  // Those that stay, by what the page says, in the order they stand in it.
  function find(suspects) {
    const found = new Set()
    for (const { element } of suspected(document, suspects)) {
      const { position, display } = styleOf(element)
      if (display !== 'none' && STAYS.test(position) && !(position === 'fixed' && boxed(element))) found.add(element)
    }
    return [...found].sort((one, other) => one.compareDocumentPosition(other) & 4 ? -1 : 1)
  }
  const named = list => list.map(element => `${own.keyOf(element, '')}${styleOf(element).position}`).join()
  // Where the page and the boxes around these have been scrolled to.
  function places(list) {
    const at = [host.scrollX, host.scrollY]
    for (const element of list) for (let box = element.parentElement; box && box !== root; box = box.parentElement) at.push(box.scrollLeft, box.scrollTop)
    return at.join()
  }

  // How far around itself a box draws its shadows.
  const reach = shadows => shadows === 'none' ? 0 : (shadows.replace(/[a-z-]+\([^)]*\)/g, '').match(/-?[\d.]+/g) ?? [])
    .reduce((sum, one) => sum + Math.abs(one), 0)
  const holds = style => style.position !== 'static' || shaped(style)
  const clips = style => style.overflowX !== 'visible' || style.overflowY !== 'visible' || /paint|strict|content/.test(style.contain)
    || (style.clipPath || 'none') !== 'none' || (style.maskImage || 'none') !== 'none'
  // Whether one that now stands in the document is cut off by a box around it, as it was not when fixed to the window.
  function cut(element) {
    const far = reach(styleOf(element).boxShadow)
    const seen = within(element).map(rectOf).filter(sighted).map(([x, y, width, height], i) => {
      const by = i ? 0 : far
      return [Math.max(x - by, 0), Math.max(y - by, 0), Math.min(x + width + by, host.innerWidth), Math.min(y + height + by, host.innerHeight)]
    })
    let held = false
    for (let box = element.parentElement; box && box !== root; box = box.parentElement) {
      const style = styleOf(box)
      held ||= holds(style)
      if (!held || !clips(style) || ofViewport(host, box)) continue
      const { left, top } = box.getBoundingClientRect(), x = left + box.clientLeft, y = top + box.clientTop
      const out = ([x0, y0, x1, y1]) => x0 < x - .5 || y0 < y - .5 || x1 > x + box.clientWidth + .5 || y1 > y + box.clientHeight + .5
      if (seen.some(out)) return true
    }
    return false
  }

  // Nothing of one is to pass while it is written another way, or back.
  function hush(element) {
    const transitions = transitionsOf(styleOf(element))
    if (SET.some(transitions.covers)) outer.wear(`${outer.keyOf(element, '')} stays`, element, '', transitions.without(SET))
  }
  const passing = element => element.getAnimations().some(one => one instanceof host.CSSTransition && SET.includes(one.transitionProperty))
  // One whose insets an animation of the page's moves is not to be given any.
  const animated = element => element.getAnimations().some(one => one.effect.getKeyframes().some(frame => INSETS.some(name => name in frame)))
  // Theirs is taken off by the mark alone, and the page has its own again at once: only then may it pass again.
  function clear() {
    for (const key of [...own.worn.keys()]) own.takeOff(key)
    own.leave()
    const hushed = [...outer.worn.keys()].filter(key => key.endsWith(' stays'))
    if (!hushed.length) return
    outer.settle()
    hushed.forEach(outer.takeOff)
    outer.dress()
  }

  // Writes those looked at, leaving as it is one out of sight that it cannot be done to. False where it cannot be done.
  function writeSeen(seen) {
    // How far the page scrolls as it is now: none of what is written here is to change it.
    const scrolls = size()
    let pins = seen.list, placed = []
    while (pins.length) {
      placed = write(pins, seen)
      if (placed && same(size(), scrolls)) break
      clear()
      // One out of sight has no layer: it may stay as it is.
      const near = pins.filter(inSight)
      if (near.length === pins.length) { refused = seen.name; return false }
      pins = near
      placed = []
    }
    written = { name: seen.name, list: pins, left: seen.list.filter(one => !pins.includes(one)), placed, places: places(pins) }
    return true
  }

  // Writes these another way. Returns those placed by numbers of ours, each with where it is to be; null where anything
  // in them is then not as it was.
  function write(pins, { rects, looks }) {
    for (const element of pins) hush(element)
    outer.dress()
    const wear = (element, css) => own.wear(own.keyOf(element, ''), element, '', css)
    for (const element of pins) wear(element, looks.get(element).sticks ? STUCK + UNSET : FIXED)
    own.dress()
    const placed = []
    for (const element of pins) {
      const want = rects.get(element), { sticks, width, height } = looks.get(element)
      if (!sticks && same(want, rectOf(element))) continue
      if (animated(element)) return null
      let css = STUCK + UNSET
      if (!sticks) {
        // By its own insets it is elsewhere: by the document's then, and given its size where that is not what it was.
        css = `${FIXED}${UNSET}top:0px!important;left:0px!important;margin:0!important;`
        wear(element, css)
        own.dress()
        const [, , wide, high] = rectOf(element)
        if (Math.abs(wide - want[2]) >= .1) css += `width:${width}!important;min-width:0!important;max-width:none!important;`
        if (Math.abs(high - want[3]) >= .1) css += `height:${height}!important;`
        wear(element, css)
        own.dress()
      }
      // Measured with those above it where they are to be, one after the other: what moves them moves it too.
      const [x, y] = rectOf(element)
      wear(element, `${css}top:${want[1] - y}px!important;left:${want[0] - x}px!important;`)
      own.dress()
      placed.push([element, want])
    }
    const astray = element => !same(rects.get(element), rectOf(element))
    const unsaid = element => styleOf(element).position !== (looks.get(element).sticks ? 'relative' : 'absolute')
    const off = pins.some(element => within(element).some(astray) || unsaid(element) || !looks.get(element).sticks && cut(element))
    return off ? null : placed
  }

  return {
    sheet,
    hold(scrollers) {
      for (const element of scrollers) outer.wear(`${outer.keyOf(element, '')} held`, element, '', 'overflow:hidden!important;')
    },
    // How those that stay are, before anything in the page is moved or said another way.
    look(suspects) {
      const list = find(suspects), all = [...new Set(list.flatMap(within))], many = all.length > MOST
      const looks = new Map(list.map(element => {
        const { position, width, height } = styleOf(element)
        return [element, { sticks: position.includes('sticky'), width, height }]
      }))
      before = { list, many, looks, name: named(list), rects: new Map(many ? [] : all.map(element => [element, rectOf(element)])) }
    },
    // Writes those looked at. False where it cannot be done to the letter, or not yet: the page is to be given back.
    write() {
      const seen = before
      before = null
      if (!seen) return true
      if (seen.many || seen.name === refused) { refused = seen.name; return false }
      // Once what passes in one of them is over.
      if (seen.list.some(passing)) return false
      // Where nothing stays nothing is done to the page.
      let done = true
      if (seen.list.length) outer.quietly(() => { done = writeSeen(seen) })
      else written = { name: seen.name, list: [], left: [], placed: [], places: places([]) }
      return done
    },
    // All as the page has it.
    off() {
      before = written = null
      clear()
    },
    // Whether these are what could not be written: they are not tried again until others stay, or the rules are others.
    refuses: suspects => refused !== null && own.aside(() => named(find(suspects))) === refused,
    forget() { refused = null },
    // Whether the page now means other than it did: another stays or one no longer, one left as it was has come into
    // sight, or one placed by a number would be elsewhere by now.
    stale(suspects) {
      if (!written) return false
      const moved = ([element, rect]) => element.isConnected && !element.getAnimations().length && !same(rect, rectOf(element))
      return written.left.some(inSight) || own.aside(() => named(find(suspects)) !== written.name || written.placed.some(moved))
    },
    // Whether what is written was written for another scroll position.
    scrolled: () => Boolean(written?.list.length) && places(written.list) !== written.places,
    // Whether one left as it was may yet come into sight by itself.
    waits: () => Boolean(written?.left.length),
    // Whether a style attribute written anew may change which stay, or where one placed by a number would be.
    restyled(element, old) {
      const says = text => text?.match(/(?<![\w-])(?:display|visibility|position)\s*:[^;]*/gi)?.join() ?? ''
      return says(old) !== says(element.getAttribute('style')) || Boolean(written?.placed.some(([one]) => one.contains(element)))
    },
  }
}
