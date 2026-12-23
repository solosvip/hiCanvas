// The pointer and the keys as a person uses them, shared by the scenarios that read a part of the
// interface against the old one (#471). Each scenario gives how long it lets the page settle after a
// key, a letter and a left press, as its old readings were taken; the driver's key itself waits too.
export const centre = b => [b[0] + b[2] / 2, b[1] + b[3] / 2]

// Until the page holds still (#480): nothing in it has changed and nothing has been animating (what
// loops for ever aside) for `quiet` ms; true then, false after `most` ms. A step that waits on this
// rather than a fixed time waits longer on a busy machine and no longer than it needs on an idle one.
// Then two frames more are drawn: a field that is switched off keeps the focus until one is, an animation of
// the app's own (the board zooming) stands where it was, and what it puts in a frame is in the page only a task
// after it. On a busy machine the next frame came more than half a second later (#871). A page that is not
// shown draws none: half a second at most.
export const still = (driver, { quiet = 120, most = 3000 } = {}) => driver.run(`new Promise(done => {
  const start = performance.now()
  let last = start
  const seen = new MutationObserver(() => { last = performance.now() })
  seen.observe(document, { subtree: true, childList: true, attributes: true, characterData: true })
  const moving = () => document.getAnimations().some(a => a.playState === 'running' && a.effect?.getComputedTiming().iterations !== Infinity)
  const frame = () => new Promise(drawn => {
    requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(drawn)))
    setTimeout(drawn, document.hidden ? 500 : ${most})
  })
  const look = async () => {
    const now = performance.now()
    if (moving()) last = now
    const held = now - last >= ${quiet}, late = () => performance.now() - start >= ${most}
    if (!held && !late()) return setTimeout(look, 16)
    await frame()
    if (held && last > now && !late()) return look()
    seen.disconnect()
    done(held)
  }
  setTimeout(look, 16)
})`)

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

// The page told to load again, then waited for until `ready` (an expression) holds on the new one. A busy
// machine can take the old page away before the telling is answered (#840): that answer, and no other
// failure, is expected to be lost.
export async function reloaded(driver, ready, { most = 30000, now = Date.now } = {}) {
  await driver.run('window.__reloading = true; setTimeout(() => location.reload(), 0); true').catch(error => {
    if (!/Execution context was destroyed/.test(String(error?.message))) throw error
  })
  const loaded = `!window.__reloading && Boolean(${ready})`
  // While the new page is on its way, asking it fails: asked again.
  for (const until = now() + most; !await driver.run(loaded).catch(() => false); await driver.wait(150)) {
    if (now() >= until) throw new Error(`页面重新载入后 ${most / 1000} 秒还没好，在等：${ready}`)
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
      await driver.wait(600)
      went.push(Math.abs(await driver.run(top) - from))
      const least = Math.min(...went)
      if (went.filter(by => by - least <= 2).length === 2 && went.at(-1) - least <= 2 || went.length === tries) break
      await driver.run(`void (${top} = ${from})`)
      await driver.wait(300)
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
  return { move, key, tapToScroll, letter, choose, drag, fixedText, rightClick, start }
}
