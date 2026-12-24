// The page in a frame, shown larger than it was laid out (#847). System WebKit draws what moves in a layer of its
// own, and a page in a frame that has one layer is drawn in layers altogether: at the size it was laid out at, and
// magnified after, so that all of it turns soft, its still text too. While it is shown larger, nothing in it is to
// need a layer: what moves is moved another way (./flat-motion.js), what only asks for a layer asks for it no more
// (./page-rules.js), and what scrolls, or stays while the page does, is held or written another way (./scrolling.js).
// The picture, the animations themselves, their times and their events stay the page's own, and stop() gives it back
// as it was, to the letter: before its words are edited and before a picture is taken of it.
//
// Some things cannot do without a layer (./layer-needs.js), and one is enough to leave the page soft whatever is done
// to the rest: then nothing is done at all. The same goes for a movement that does not come out as it was, and for what
// passes from one look to another (a transition, soon over). Whether it is quick enough this way is seen from outside
// (renderer/sharp-pages.js).
import { MOVED, namesIn, near, numbers, registration, sameFilter, transitionsOf, underneath } from './flat-motion.js'
import { PSEUDOS, createLayerNeeds, matchedBy } from './layer-needs.js'
import { watchActs } from './page-acts.js'
import { createInlineRules, createPageRules, deepStyled, scriptedWay } from './page-rules.js'
import { createScrolling } from './scrolling.js'
import { createWardrobe } from './worn-rules.js'

// How often it is looked over without a sign of a change, in milliseconds.
const ROUND = 500
// How many animations that are over are kept for an element, of those its scripts made: they may make them without end.
const OVER = 8
// How long after its start a movement is seen, in milliseconds.
const SOON = 50
// Turned soft and sharp again more often than this, in so many milliseconds, a page is worse to look at than a soft one:
// it is left soft until for as long nothing in it has passed from one look to another, nor its rules have changed.
const OFTEN = 4, WHILE = 5000

// `told()`: it needs fewer layers from now on, or there is much more to draw in it.
export function createSharpDrawing(host, told = () => {}) {
  const { document } = host, root = document.documentElement, sheet = new host.CSSStyleSheet()
  const scrollersIn = createLayerNeeds(host)
  const styleOf = (element, pseudo) => host.getComputedStyle(element, pseudo || null)
  // Asked for; done; given up until asked for anew; something may have changed that is seen only by looking.
  let on = false, flat = false, left = false, dirty = true, news = false
  let answered = 0, turns = [], restless = false, passed = -Infinity
  let suspects = [], turned = [], blocked = false, seen = -Infinity, timer = null

  // Other sheets of rules than before: the engine may have made or let go of a layer.
  const { worn, keyOf, wear, takeOff, dress, leave } = createWardrobe(document, sheet, () => { news = true })
  // Has the style of the whole page worked out now; returns the animations there are.
  const settle = () => document.getAnimations()
  const scrolling = createScrolling(host, { worn, keyOf, wear, takeOff, dress, settle }, () => { news = true })
  // What in the page's rules, and in style attributes, asks for a layer.
  const rules = createPageRules(host, sheet, scrolling.sheet), inline = createInlineRules()
  const keyFor = ({ effect }) => keyOf(effect.target, effect.pseudoElement ?? '')


  // The animations of each element, the lowest first, each with the way it is said flat. Not the transitions: they are
  // soon over, and what is said for them would start others.
  const scripted = new WeakMap(), UNREAD = { moves: true, composites: [], flat: null, back() {} }
  const { setKeyframes } = host.KeyframeEffect.prototype
  function wayOf({ effect, animationName }) {
    if (animationName !== undefined) return rules.keyframes(animationName) ?? UNREAD
    return scripted.get(effect) ?? scripted.set(effect, scriptedWay(effect, frames => setKeyframes.call(effect, frames))).get(effect)
  }
  // Those said flat. One that is over the engine tells of no more, but the page may yet turn it back (a film does):
  // it stays with its element, in its place.
  let order = 0
  const kept = new Map(), byScript = ({ animationName }) => animationName === undefined
  function over(live) {
    const list = [...kept.keys()].filter(one => !live.has(one)), made = new Map()
    return list.reverse().filter(one => {
      const element = one.effect?.target, times = (made.get(element) ?? 0) + byScript(one)
      made.set(element, times)
      const stays = one.playState !== 'idle' && element?.isConnected && !(byScript(one) && times > OVER)
      if (!stays) kept.delete(one)
      return stays
    }).reverse()
  }
  function inPlace({ element, pseudo, moves }) {
    const names = styleOf(element, pseudo).animationName.split(', ')
    const place = ({ animation }) => byScript(animation) ? names.length + (kept.get(animation) ?? Infinity) : names.indexOf(animation.animationName)
    moves.sort((one, other) => (place(one) - place(other)) || 0)
  }
  // Whether one of `list` passes from one look to another by itself now, by a property that moves it too.
  function passingIn(list, live) {
    const passing = live.filter(one => one instanceof host.CSSTransition && MOVED.includes(one.transitionProperty))
    return passing.some(one => list.some(({ key, moves }) => key === keyFor(one) && moves.some(({ way }) => way.flat?.told[one.transitionProperty])))
  }
  function moving() {
    const list = settle(), live = new Set(list), all = new Map(), used = new Set(spoken), rest = new Set(over(live))
    for (const animation of [...live, ...rest]) {
      const { effect } = animation, element = effect?.target, pseudo = effect?.pseudoElement ?? ''
      if (!element || !PSEUDOS.includes(pseudo) || animation instanceof host.CSSTransition) continue
      const way = wayOf(animation), key = way.moves && keyOf(element, pseudo)
      if (!key) continue
      if (!all.has(key)) all.set(key, { key, element, pseudo, moves: [], drawn: !element.ownerSVGElement })
      all.get(key).moves.push({ animation, way })
    }
    for (const one of all.values()) if (one.moves.length > 1 && one.moves.some(({ animation }) => rest.has(animation))) inPlace(one)
    // Inside a picture (SVG) nothing has a layer: said flat only what moves there by the same @keyframes as others.
    for (let size = -1; size !== used.size;) {
      size = used.size
      for (const one of all.values()) {
        one.drawn ||= one.moves.some(({ way }) => used.has(way))
        if (one.drawn) for (const { way } of one.moves) used.add(way)
      }
    }
    const drawn = [...all.values()].filter(one => one.drawn)
    return { drawn, passing: passingIn(drawn, list) }
  }

  // Another text of a @keyframes the engine gives to those who move an element by it, and not to one that waits for its
  // turn or is over where another goes on: for as long as `change` takes, it is to hold its ends.
  const rests = one => !byScript(one) && wayOf(one).moves && one.effect.getComputedTiming().progress === null
  function quietly(change) {
    const live = settle(), held = [...over(new Set(live)), ...live].filter(rests).map(({ effect }) => ({ effect, fill: effect.getTiming().fill }))
    for (const { effect } of held) effect.updateTiming({ fill: 'both' })
    change()
    if (held.length) settle()
    for (const { effect, fill } of held) effect.updateTiming({ fill })
  }
  // While looks are compared their animations stand still; after, they are where they would have been.
  const goes = ({ animation: { playState, pending, startTime } }) => playState === 'running' && !pending && startTime !== null
  function standing(moves, compare) {
    const going = moves.filter(goes).map(({ animation }) => ({ animation, rate: animation.playbackRate, from: animation.startTime }))
    for (const { animation } of going) animation.playbackRate = 0
    try { return compare() } finally {
      for (const { animation, rate, from } of going) { animation.playbackRate = rate; animation.startTime = from }
    }
  }

  // How an element looks now, as numbers.
  function look({ element, pseudo }) {
    const style = styleOf(element, pseudo), { a, b, c, d, e, f } = new host.DOMMatrix(style.transform)
    const [x = 0, y = 0] = numbers(style.translate), [sx = 1, sy = sx] = numbers(style.scale), angle = numbers(style.rotate).at(-1) ?? 0
    return { shape: [a, b, c, d, sx, sy, Number(style.opacity)], place: [e, f, x, y, angle], filter: style.filter }
  }
  const alike = (one, other) => near(one.shape, other.shape, .003) && near(one.place, other.place, .05) && sameFilter(one.filter, other.filter)
  const matrixOf = text => { try { return String(new host.DOMMatrix(text)) } catch { return null } }
  // What it has without what moves it. Of an element's own, percentages stay percentages.
  function baseOf({ element, pseudo }) {
    const style = styleOf(element, pseudo), map = pseudo ? null : element.computedStyleMap()
    const base = Object.fromEntries(MOVED.map(name => [name, String((map ? map.get(name) : style[name]) ?? 'none')]))
    // In a picture it may stand in an attribute, which holds only while there is no other.
    return base.transform === 'none' && element.ownerSVGElement && element.hasAttribute('transform') ? null : base
  }
  const inlineMoves = element => element.style ? MOVED.map(name => element.style.getPropertyValue(name)).join(';') : ''
  function compositeOf({ animation: { effect }, way }) {
    const all = [effect.composite, effect.iterationComposite, ...way.composites]
    return all.find(one => one && one !== 'auto' && one !== 'replace') ?? 'replace'
  }

  // The elements said flat, by key; the ways that are; the animations that cannot be, or came out otherwise; and what came
  // out right, whatever the numbers in it.
  const groups = new Map(), spoken = new Set(), refused = new WeakSet(), registered = new Set(), proven = new Set()
  const likeOf = said => JSON.stringify(said).replace(/-?[\d.]+(?:e[-+]?\d+)?/gi, '0')
  const caseOf = ({ moves }, css) => likeOf([css, ...moves.filter(isOn).map(move => [move.way.flat.frames, compositeOf(move)])])
  function prove({ moves, like }) {
    proven.add(like)
    for (const { way } of moves.filter(isOn)) proven.add(likeOf(way.flat.frames))
  }
  function refuse(moves) {
    for (const { animation } of moves) refused.add(animation)
    return false
  }
  // Leaves on those of these that pass from one look to another by themselves only what keeps them from it. Returns the
  // ones the page has changed since they were said flat: they are to pass.
  function bare(keys) {
    const passing = keys.map(key => groups.get(key)).filter(group => group?.still)
    for (const { key, still } of passing) worn.get(key).css = still
    if (passing.length) dress()
    return passing.filter(group => { const now = baseOf(group); return group.names.some(name => now?.[name] !== group.base[name]) })
  }
  function undress(keys) {
    bare(keys)
    for (const key of keys) { groups.delete(key); takeOff(key) }
    dress()
  }
  // What an element is to say itself, by what it has without what moves it (underneath() in ./flat-motion.js).
  const sayingOf = ({ moves }, base) => {
    return base && underneath(moves.map(move => ({ told: move.way.flat.told, composite: compositeOf(move) })), base, matrixOf)
  }
  function put(one, css, base, passing) {
    const { key, element, pseudo, moves } = one, names = MOVED.filter(name => moves.some(({ way }) => way.flat.told[name]))
    const changing = [...namesIn(css), ...names], still = changing.some(passing.covers) ? passing.without(changing) : ''
    for (const name of namesIn(css)) if (!registered.has(name)) { registered.add(name); register(name) }
    groups.set(key, { ...one, inline: inlineMoves(element), names, base, still, like: caseOf(one, css) })
    wear(key, element, pseudo, css + still)
    for (const { animation } of moves) if (!kept.has(animation)) kept.set(animation, ++order)
  }
  const passingOf = ({ element, pseudo }) => transitionsOf(styleOf(element, pseudo))
  // Says at once who in `batch` is like one that came out right, by ways that are said flat; returns the others. Shown as the
  // page has it first, to be compared, it would have a layer for a moment, and the page be soft until it is drawn anew.
  function sayAgain(batch) {
    const own = one => groups.get(one.key)?.still || MOVED.some(passingOf(one).covers)
    const able = batch.filter(one => one.moves.every(({ way }) => spoken.has(way)) && !own(one))
    if (!able.length) return batch
    undress(able.map(({ key }) => key))
    const bases = able.map(baseOf), said = able.map((one, i) => sayingOf(one, bases[i]))
    const known = able.filter((one, i) => said[i] && proven.has(caseOf(one, said[i])))
    for (const one of known) put(one, said[able.indexOf(one)], bases[able.indexOf(one)], passingOf(one))
    dress()
    settle()
    for (const way of new Set(known.flatMap(({ moves }) => moves.map(({ way }) => way)))) way.say()
    return batch.filter(one => !known.includes(one))
  }
  // Whether all in `batch` could be said flat, and look as they did. `all`: those too who may share a @keyframes with them.
  const flatten = (batch, all) => standing(batch.flatMap(one => one.moves), () => saidFlat(batch, all))
  function saidFlat(batch, all) {
    const moves = batch.flatMap(one => one.moves), ways = new Set(moves.map(({ way }) => way)), keys = batch.map(({ key }) => key)
    for (const way of ways) if (!way.flat) return refuse(moves.filter(one => one.way === way))
    for (const way of ways) { spoken.add(way); way.back() }
    undress(keys)
    // One that came to its end after the last frame is still seen as it was in that frame, until it is told of again.
    for (const { animation: { playState, effect } } of moves) if (playState === 'finished') effect.updateTiming({})
    const was = batch.map(look)
    if (passingIn(batch, settle())) return false
    const passings = batch.map(passingOf)
    batch.forEach(({ key, element, pseudo }, i) => { if (MOVED.some(passings[i].covers)) wear(key, element, pseudo, passings[i].without(MOVED)) })
    dress()
    for (const way of ways) way.say()
    const bases = batch.map(baseOf)
    for (const way of ways) way.back()
    for (const [i, one] of batch.entries()) {
      const css = sayingOf(one, bases[i])
      if (!css) return refuse(one.moves)
      if (css === 'close') {
        one.moves.find(({ way }) => way.flat.told.transform).way.closed = true
        return flatten(all, all)
      }
      put(one, css, bases[i], passings[i])
    }
    dress()
    // An animation that has only just begun is counted, from another text of its @keyframes, by what the element has at
    // that moment, and by nothing it is given after: so this comes last.
    settle()
    for (const way of ways) way.say()
    return batch.every((one, i) => {
      const now = look(one), group = groups.get(one.key)
      if (!alike(was[i], now)) return refuse(one.moves)
      // At its very start nothing is seen of whether it moves: looked at once more when it should have. Where nothing
      // of it is on any more, what is seen now is all there is to it.
      if (allUnderWay(one.moves)) prove(group)
      else group.start = now
      return true
    })
  }
  const underWay = ({ animation: { pending, effect } }) => !pending && effect.getComputedTiming().progress > 0
  // Not over, or seen though it is.
  const isOn = ({ animation: { playState, effect } }) => playState !== 'finished' || effect.getComputedTiming().progress !== null
  // What is over, kept in its place for a page that turns it back, is not waited for.
  const allUnderWay = moves => moves.filter(isOn).every(underWay)
  function register(name) {
    try { host.CSS.registerProperty(registration(name)) } catch { /* Said once before on this page. */ }
  }
  // Whether what moves it is what it was said flat for.
  function done({ key, moves }) {
    const group = groups.get(key)
    if (!group || group.stale || group.moves.length !== moves.length) return false
    if (!group.moves.every(({ animation, way }, i) => animation === moves[i].animation && way === moves[i].way)) return false
    if (!group.start || !moves.some(isOn) || !allUnderWay(moves)) return true
    const { start } = group
    group.start = null
    if (alike(start, look(group))) return false
    prove(group)
    return true
  }

  // What moves does so as the page has it again. Those the page has changed are held as they were until all else is
  // done, and pass on from there as they would have. They are let go by their mark alone: at any change of a stylesheet
  // WebKit (27.2, 2026-12-23) counts the animations anew, and a transition that begins or goes on then does so without
  // them, to begin once more a frame later.
  function letGo(more = () => {}) {
    const passing = bare([...groups.keys()]), last = passing.map(({ key }) => key)
    for (const way of spoken) { way.back(); way.closed = false }
    spoken.clear()
    for (const { key, names, base, still } of passing) worn.get(key).css = names.map(name => `${name}:${base[name]}!important;`).join('') + still
    undress([...groups.keys()].filter(key => !last.includes(key)))
    more()
    groups.clear()
    if (!last.length) return
    settle()
    last.forEach(takeOff)
    leave()
    settle()
  }
  function goBack() {
    flat = false
    letGo(() => {
      scrolling.off()
      for (const key of [...worn.keys()]) if (!groups.has(key)) takeOff(key)
      hushed(inline.elements(), () => { rules.unsay(); inline.unsay() })
    })
  }
  // `change` says the `transform` of some in other words, and no more: those who pass from one to another by themselves
  // are not to now. `styled`: those whose own style attribute says it.
  function hushed(styled, change) {
    const passing = new Set(settle().filter(one => one.transitionProperty === 'transform').map(keyFor)), held = []
    const whom = [...turned.flatMap(selector => matchedBy(document, selector)), ...styled.map(element => ({ element, pseudos: [''] }))]
    for (const { element, pseudos } of whom) for (const pseudo of pseudos) {
      const key = keyOf(element, pseudo), own = transitionsOf(styleOf(element, pseudo))
      if (passing.has(key) || !own.covers('transform')) continue
      wear(`${key} hushed`, element, pseudo, own.without(['transform']))
      held.push(`${key} hushed`)
    }
    change()
    dress()
    if (!held.length) return
    settle()
    held.forEach(takeOff)
    dress()
  }

  function readRules() {
    if (flat || worn.size) quietly(goBack)
    const found = rules.read(), attributeFilter = ['style', 'class', 'hidden', 'open', ...found.attributes]
    suspects = found.suspects; turned = found.turned; dirty = true; seen = -Infinity; scrolling.forget()
    observer.observe(document, { subtree: true, childList: true, attributes: true, attributeOldValue: true, attributeFilter })
  }
  // Done at the end of a frame, once the page's own scripts are through and its style is worked out: what began in
  // this frame is said flat before the frame is drawn.
  function lookOver() {
    const now = host.performance.now()
    if (restless && rules.changed()) { readRules(); passed = now }
    if (restless && now - passed > WHILE) restless = left = false
    if (!on || left) return
    try {
      if (rules.changed()) readRules()
      const { drawn, passing } = moving()
      if (dirty && now - seen >= ROUND) {
        dirty = false; seen = now
        // Other elements stay than did: all is given back, and done anew from how the page has it.
        if (scrolling.stale(suspects)) quietly(goBack)
        const scrollers = scrollersIn(suspects)
        blocked = !scrollers || scrolling.refuses(suspects)
        if (!blocked) { scrolling.hold(scrollers); dress() }
      }
      const cannot = drawn.some(({ moves }) => moves.some(({ animation }) => refused.has(animation)))
      if (blocked || cannot) {
        if (flat || worn.size) quietly(goBack)
        dirty ||= !blocked
      } else if (passing) {
        if (spoken.size) quietly(letGo)
      } else {
        const fresh = drawn.filter(one => !done(one)), keys = new Set(drawn.map(one => one.key)), gone = [...groups.keys()].filter(key => !keys.has(key))
        if (!flat) scrolling.look(suspects)
        if (!flat || fresh.length || gone.length) quietly(() => sayAll(drawn, fresh, gone))
        // What stays is written last, when nothing else of the page is to move by what we do.
        quietly(() => { blocked = !scrolling.write() })
        if (blocked) { dirty = true; quietly(goBack) }
        // The page may have put its own list of them.
        if (!document.adoptedStyleSheets.includes(sheet)) dress()
      }
      const again = news && flat && !passing
      if (again && !(now - turns.at(-1) < ROUND)) turns = [...turns.filter(at => now - at < WHILE), now]
      if (turns.length > OFTEN) rest(now)
      else if (again || flat && drawn.filter(goesOn).length > answered * 1.5 + 5) told()
      news = false
    } catch (error) { giveUp(error) }
    observer.takeRecords()
  }
  function giveUp(error) {
    left = true
    goBack()
    host.console.warn('hiCanvas: this page stays soft when it is zoomed in.', error)
  }
  function rest(now) {
    left = restless = true; passed = now; turns = []
    quietly(goBack)
  }
  function sayAll(drawn, fresh, gone) {
    if (!flat) { flat = news = true; hushed([...document.querySelectorAll('[style]')].filter(deepStyled), () => { rules.sayFlat(); inline.sayIn(root) }) }
    // None of this makes a layer, or does away with one.
    const had = news, old = [...fresh.map(({ key }) => key).filter(key => groups.has(key)), ...gone]
    const rest = bare(old).length ? null : sayAgain(fresh)
    if (rest && gone.length) undress(gone)
    news = had
    if (!rest || rest.length && !flatten(rest, drawn)) { letGo(); host.requestAnimationFrame(soon); return }
    if (rest.length) host.setTimeout(soon, SOON)
    // A @keyframes nobody moves by now stays said flat: who begins to is without a layer from its first frame on.
    const used = new Set(drawn.flatMap(one => one.moves.map(({ way }) => way)))
    for (const way of spoken) if (!used.has(way) && !way.shared) { way.back(); way.closed = false; spoken.delete(way) }
  }

  const end = new host.ResizeObserver(lookOver)
  const soon = () => { if (on) { end.unobserve(root); end.observe(root) } }
  const signed = ({ type, propertyName }) => {
    if (MOVED.includes(propertyName)) { news = true; passed = host.performance.now() }
    // A popover opens with no sign of it on the page; one out of sight may have come in by what has just ended.
    dirty ||= type === 'toggle' || scrolling.waits()
    soon()
  }
  // By a script: nobody else scrolls. What stays was written for where it was, and is looked at anew.
  const scrolled = () => {
    if (!scrolling.scrolled()) return
    quietly(goBack)
    dirty = true; seen = -Infinity
    soon()
  }
  const resized = () => { readRules(); soon() }

  // Animation.commitStyles() writes what is animated into the style attribute: what is ours there is put as the page means it.
  function keepCommitted(element, css = '') {
    const { style } = element
    for (const [, name, text] of css.matchAll(/([\w-]+):([^;]*var\([^;]*)!important;/g)) {
      if (![...namesIn(text)].some(one => style.getPropertyValue(one))) continue
      style.setProperty(name, text.replace(/var\((--hicanvas-[\w-]+)\)/g, (whole, one) => style.getPropertyValue(one) || whole))
    }
    for (const one of namesIn(css)) style.removeProperty(one)
  }
  const observer = new host.MutationObserver(records => {
    let now = false
    for (const { type, target, attributeName, oldValue, addedNodes } of records) {
      if (attributeName === 'style') {
        const key = keyOf(target, ''), group = groups.get(key)
        if (group) keepCommitted(target, worn.get(key).css)
        if (flat) inline.say(target)
        if (group && inlineMoves(target) !== group.inline) group.stale = true
        if (flat && scrolling.restyled(target, oldValue)) dirty = now = true
        continue
      }
      dirty = now = true
      if (flat) for (const node of addedNodes) inline.sayIn(node)
      // Another class may have the elements in it look otherwise underneath.
      if (type === 'attributes') for (const group of groups.values()) if ((target.parentNode ?? target).contains(group.element)) group.stale = true
    }
    // At once where a @keyframes is said flat: who begins to move by it stands still until it is seen. A script that puts
    // an element in and then moves it is heard of here first: what it has begun is said before it is looked at, or each
    // such element would be taken for something new, and a page that keeps making them be left soft.
    if (now && spoken.size) { sayBegun(); lookOver() }
    else soon()
    observer.takeRecords()
  })
  const signs = ['animationstart', 'animationend', 'transitionend', 'transitioncancel', 'toggle']
  const { Element: { prototype: element }, Animation: { prototype: animation }, KeyframeEffect: { prototype: effect } } = host
  // Frames the page gives are its own from then on.
  const forget = one => { spoken.delete(scripted.get(one)); scripted.delete(one) }
  // What a script begins, once it is through and before anything is worked out: at once said flat where the like of it was.
  const begun = new Set()
  const known = (way, closed) => { way.closed = closed; return way.flat && proven.has(likeOf(way.flat.frames)) }
  function sayBegun() {
    for (const one of begun) {
      const element = one.effect?.target, way = flat && !left && element && !element.ownerSVGElement && wayOf(one)
      if (!way || !way.moves) continue
      if (known(way, true) || known(way, false)) { spoken.add(way); way.say() }
    }
    begun.clear()
  }
  function begunAgain() {
    sayBegun()
    lookOver()
  }
  function heedBegun(target, made) {
    if (!begun.size) host.queueMicrotask(begunAgain)
    begun.add(made)
  }
  // What the page's scripts begin or turn back is seen in the same frame.
  const acts = watchActs([
    [element, 'animate', 'value', heedBegun], [animation, 'play', 'value'], [animation, 'currentTime', 'set'], [effect, 'setKeyframes', 'value', forget],
  ], soon)

  function begin() {
    on = true; left = restless = false; turns = []
    for (const sign of signs) document.addEventListener(sign, signed, true)
    document.addEventListener('scroll', scrolled, true)
    host.addEventListener('resize', resized)
    acts.begin()
    timer = host.setInterval(soon, ROUND)
    readRules()
  }
  function stop() {
    if (!on) return
    on = false
    host.clearInterval(timer)
    end.disconnect()
    observer.disconnect()
    for (const sign of signs) document.removeEventListener(sign, signed, true)
    document.removeEventListener('scroll', scrolled, true)
    host.removeEventListener('resize', resized)
    acts.end()
    if (flat || worn.size) quietly(goBack)
    // Nobody wears anything of our sheets now. They go once no transition does: letGo() says why.
    void Promise.allSettled(settle().filter(one => one instanceof host.CSSTransition).map(one => one.finished)).then(() => {
      if (!on) document.adoptedStyleSheets = document.adoptedStyleSheets.filter(one => one !== sheet && one !== scrolling.sheet)
    })
  }
  // What moves and is not over: what is over is drawn no more, however it is drawn.
  const goesOn = ({ moves }) => moves.some(({ animation }) => animation.playState !== 'finished')
  return {
    // Draws it sharp if no more than `most` things move in it, and as long as it is not told to stop. Returns how many
    // do, none where it cannot be; nothing where they are more: then it is as the page has it.
    start(most) {
      try {
        if (!on) begin()
        answered = moving().drawn.filter(goesOn).length
        if (answered > most) { stop(); return undefined }
        lookOver()
        return flat ? answered : 0
      } catch (error) {
        giveUp(error)
        stop()
        return undefined
      }
    },
    stop,
  }
}
