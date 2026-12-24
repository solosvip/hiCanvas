// The pointer and the keys as a person uses them, shared by the scenarios that read a part of the
// interface against the old one (#471). Each scenario gives how long it lets the page settle after a
// key, a letter and a left press, as its old readings were taken; the driver's key itself waits too.
import { underWay } from './under-way.mjs'

export const centre = b => [b[0] + b[2] / 2, b[1] + b[3] / 2]

// Until the page holds still (#480): nothing in it has changed and nothing has been animating (what
// loops for ever aside) for `quiet` ms. A step that waits on this rather than a fixed time waits longer on
// a busy machine and no longer than it needs on an idle one. A page not still after `most` ms fails the
// step, saying what it was at (#886): read then, a colour half way to another would be taken for the page's own.
// Then two frames more are drawn: a field that is switched off keeps the focus until one is, an animation of
// the app's own (the board zooming) stands where it was, and what it puts in a frame is in the page only a task
// after it. On a busy machine the next frame came more than half a second later (#871). A page that is not
// shown draws none: half a second at most.
export async function still(driver, { quiet = 120, most = 10000 } = {}) {
  const held = await (driver.still ? driver.still({ quiet, most }) : driver.run(untilStill(quiet, most)))
  if (held !== true) throw new Error(`等了 ${most / 1000} 秒页面还没停稳：${held}`)
}
const untilStill = (quiet, most) => `new Promise(done => {
  const start = performance.now()
  let last = start, change = null
  const seen = new MutationObserver(records => { last = performance.now(); change = records.at(-1) })
  seen.observe(document, { subtree: true, childList: true, attributes: true, characterData: true })
  const moving = () => document.getAnimations().filter(a => a.playState === 'running' && a.effect?.getComputedTiming().iterations !== Infinity)
  const frame = () => new Promise(drawn => {
    requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(drawn)))
    setTimeout(drawn, document.hidden ? 500 : ${most})
  })
  const look = async () => {
    const now = performance.now()
    if (moving().length) last = now
    const held = now - last >= ${quiet}, late = () => performance.now() - start >= ${most}
    if (!held && !late()) return setTimeout(look, 16)
    await frame()
    if (held && last > now && !late()) return look()
    seen.disconnect()
    done(held || (${underWay})(moving(), change))
  }
  setTimeout(look, 16)
})`

// What `look` finds, once it is there. The part a key or a press opens can come after the page has already
// looked still, on a busy machine (#733): so what is to be pressed is waited for, and the page left to settle
// again once it came. After `most` ms without it, `missing` is thrown.
export async function appeared(driver, look, missing, { most = 5000, now = Date.now } = {}) {
  let found = await look()
  if (found) return found
  for (const until = now() + most; !found && now() < until; found = await look()) await driver.wait(30)
  if (found) { await still(driver); found = await look() }
  if (!found) throw new Error(missing)
  return found
}

// Until what ⌘Z takes back has gone: pressed while the save before it is under way, it is done once
// that save is in (#804), after the page has looked still. One never undone is read as it stands, and
// the reading says so.
export async function undone(driver, look, { most = 5000, now = Date.now } = {}) {
  await still(driver)
  for (const until = now() + most; !await look() && now() < until;) await driver.wait(30)
  await still(driver)
}

// Until `going` is false: something the app works at (a note's picture being drawn and sent), which takes the
// time it takes however fast the page's clock goes (page-clock.mjs), so it is given `most` ms by the wall's.
// One still going then is read as it stands, and the reading says so.
export async function over(driver, going, { most = 8000, now = Date.now } = {}) {
  for (const until = now() + most; await going() && now() < until;) await driver.wait(100)
}

// WebKit at times leaves a part of a gesture half way for good once the page's clock has set it ahead (an icon in the
// film panel, now and then on a crowded machine, #886): it works it out again when something else of that part moves.
// So each of `parts` (a selector) is given a movement of nothing, called off at once, before it is read.
export const workedOut = (driver, parts) => driver.run(
  `document.querySelectorAll(${JSON.stringify(parts)}).forEach(part => part.animate({ opacity: [1, 1] }, 1).cancel())`)

// The button `id` under the pointer, once the browser has seen that it is: one let go again after what it sent is made
// anew, and has nothing of the pointer until the browser looks where that is, which no clock of the page tells (#886).
export const underPointer = (driver, id) => appeared(driver,
  () => driver.run(`!!document.querySelector('[data-testid="${id}"]')?.matches(':hover')`), `鼠标停在「${id}」上，它却没认出来`)

// How far a page is that does not come, for the report: whether the old one is still there, what the new one has read
// and shows, and which of the files it names have not arrived.
const halfway = `(() => {
  const come = new Set(performance.getEntriesByType('resource').map(entry => entry.name))
  const named = [...document.querySelectorAll('script[src], link[href], img[src], iframe[src]')].map(part => part.src || part.href)
  return { 旧页面还在: window.__reloading === true, 读到: document.readyState, 显示: (document.body?.innerText ?? '').slice(0, 200),
    来了的文件: come.size, 没来的: named.filter(name => !come.has(name)).slice(0, 8) }
})()`

// The page told to load again, then waited for until `ready` (an expression) holds on the new one. A busy
// machine can take the old page away before the telling is answered (#840): that answer, and no other
// failure, is expected to be lost. All of it is asked aside: a `run` that fails fails every one after it, and the
// page that had come long since was never seen (#918).
export async function reloaded(driver, ready, { most = 30000, now = Date.now } = {}) {
  await driver.aside('window.__reloading = true; setTimeout(() => location.reload(), 0); true').catch(error => {
    if (!/Execution context was destroyed/.test(String(error?.message))) throw error
  })
  const loaded = `!window.__reloading && Boolean(${ready})`
  // While the new page is on its way, asking it fails: asked again.
  for (const until = now() + most; !await driver.aside(loaded).catch(() => false); await driver.wait(150)) {
    if (now() < until) continue
    const shown = await driver.aside(halfway).catch(error => String(error?.message).slice(0, 200))
    throw new Error(`页面重新载入后 ${most / 1000} 秒还没好，在等：${ready}；页面现在：${JSON.stringify(shown)}`)
  }
  await driver.wait(800)
}

// The middle of what `expression` finds, once it is there: where a pointer goes to press it.
export const middle = (driver, expression, options) => appeared(driver, () => driver.run(`(e => e && (r => [Math.round(r.x + r.width / 2),
  Math.round(r.y + r.height / 2)])(e.getBoundingClientRect()))(${expression})`), `找不到 ${expression}`, options)

// Keys by their names, as the window gets them: the virtual key and the code.
const codes = {
  ArrowDown: [40, 'ArrowDown'], ArrowUp: [38, 'ArrowUp'], ArrowRight: [39, 'ArrowRight'], ArrowLeft: [37, 'ArrowLeft'],
  Escape: [27, 'Escape'], Enter: [13, 'Enter'], Tab: [9, 'Tab'], Home: [36, 'Home'], End: [35, 'End'], Backspace: [8, 'Backspace'],
  PageUp: [33, 'PageUp'], PageDown: [34, 'PageDown'], '.': [190, 'Period'], '/': [191, 'Slash'],
}

export function pointerSteps(driver, { key: afterKey = 0, letter: afterLetter = 0, choose: afterChoose = 400 } = {}) {
  const settle = async ms => { if (ms) await driver.wait(ms) }
  const move = async ([x, y], ms = 250) => { await driver.mouse('mouseMoved', x, y); await driver.wait(ms) }
  // What was under the still pointer has moved away: once all has come to rest, the pointer is stirred where it is.
  // The old interface showed at once what is under it now, WebKit does only now and then until the pointer moves
  // (#716); stirred before the page was laid out anew, it stayed on what had been there (#886).
  const stir = async at => { await still(driver); await move(at) }
  // A named key (an arrow, Esc, Enter, Tab, Home, End, Page Up/Down, Backspace, '.', '/'), with keys held.
  const key = async (name, modifiers = 0) => {
    if (!codes[name]) throw new Error(`没有登记的键：${name}`)
    const [vk, code] = codes[name]
    await driver.key(name, code, modifiers, { vk }); await settle(afterKey)
  }
  // A letter or a digit, with keys held.
  const letter = async (k, modifiers = 0) => {
    await driver.key(k, /\d/.test(k) ? `Digit${k}` : `Key${k.toUpperCase()}`, modifiers, { vk: k.toUpperCase().charCodeAt(0) })
    await settle(afterLetter)
  }
  // A key that scrolls (↓) goes on scrolling for as long as the system takes it to be held down: let go at once it
  // moves one step, 60 to 80 ms later already more (measured in a Mac's WebKit, #840). Down and up are sent together,
  // but a busy machine may still hold up the scrolling, which goes on beside the page: 68 for 40 was read with the
  // key down for less than 50 ms by the page's clock (#871). It only ever makes it longer. So the key is
  // tapped from the same place until two taps went equally far and none less far; one that scrolls too far of itself
  // does so every time, and still reads so. `target` gives the scrolled element.
  const tapToScroll = async (name, target, { tries = 6, say = console.log } = {}) => {
    const [vk, code] = codes[name], top = `(${target}).scrollTop`, from = await driver.run(top), went = []
    for (;;) {
      await driver.key(name, code, 0, { vk, together: true })
      // A longer scroll comes to rest first, or it would go on from where it is put back.
      await (driver.sleep ?? driver.wait)(600)
      went.push(Math.abs(await driver.run(top) - from))
      const least = Math.min(...went)
      if (went.filter(by => by - least <= 2).length === 2 && went.at(-1) - least <= 2 || went.length === tries) break
      await driver.run(`void (${top} = ${from})`)
      await (driver.sleep ?? driver.wait)(300)
    }
    if (went.length > 2) say(`${name} 每次滚得不一样远，按两次相同的最近的算：${went.map(Math.round).join('、')}`)
    await settle(afterKey)
  }
  // A left press at a point, with keys held.
  const choose = async (point, modifiers = 0) => {
    await driver.mouse('mouseMoved', ...point)
    await driver.mouse('mousePressed', ...point, { modifiers }); await driver.mouse('mouseReleased', ...point, { modifiers })
    await settle(afterChoose)
  }
  // A left drag from `from` to `to`, in ten moves as a hand drags.
  const drag = async (from, to) => {
    await driver.mouse('mouseMoved', ...from)
    await driver.mouse('mousePressed', ...from)
    for (let i = 1; i <= 10; i++) await driver.mouse('mouseMoved', ...[0, 1].map(k => from[k] + (to[k] - from[k]) * i / 10), { buttons: 1 })
    await driver.mouse('mouseReleased', ...to)
    await settle(afterChoose)
  }
  // A text of fixed width (#549): dragged out with the text tool (the old app makes one only on a
  // long drag, 700 across), `words` typed into it, Esc ending the typing with it chosen.
  const fixedText = async (from, to, words) => {
    await letter('t')
    await still(driver)
    await drag(from, to)
    await driver.cdp('Input.insertText', { text: words })
    await still(driver)
    await key('Escape')
  }
  // A right press, as the window gets one from the mouse: down and up with the right button.
  const rightClick = async ([x, y], ms = 500) => {
    await driver.mouse('mouseMoved', x, y)
    await driver.mouse('mousePressed', x, y, { button: 'right', buttons: 2 }); await driver.mouse('mouseReleased', x, y, { button: 'right', buttons: 0 })
    await driver.wait(ms)
  }
  // The board chosen at `away`, made dark by ⌘/ for the dark readings, the pointer left there. A
  // page just opened can miss the keys, so they are pressed again until the board is dark (the new
  // interface's root says so, the old one's board is of the dark theme), or it fails (#441).
  const start = async (theme, away) => {
    await driver.click(...away)
    const dark = `Boolean(document.querySelector('[data-canvas-theme="dark"]'))`
    for (let tries = 0; theme === 'dark' && !(await driver.run(dark)); tries++) {
      if (tries === 4) throw new Error('按了 4 次 ⌘/ 画板还不是深色。')
      await driver.key('/', 'Slash', 4, { vk: 191 }); await driver.wait(600)
    }
    await move(away)
  }
  return { move, stir, key, tapToScroll, letter, choose, drag, fixedText, rightClick, start }
}
