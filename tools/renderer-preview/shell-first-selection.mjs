import assert from 'node:assert/strict'

// #845: the first thing selected after the app opens, in the Swift shell itself. The page stood still for about a
// second (698 to 1514 ms on a cloud Mac) while the outline canvas got its graphics process and its layer, which only
// the shell's WebKit does; brought up beforehand (renderer/outline-warm-up.js), 77 ms at most. Run by
// ./shell-window-steps.mjs before anything else in the app is drawn or chosen, by square a's left edge at (100, 140). The page notes the
// time every 5 ms: a stop is what lies between two of them.
const MOST = 400, OPENINGS = 3
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
// Whether anything is drawn on the outline canvas: '' when there is, 'hidden' when not.
const outlines = it => it.shell.evaluate(`return document.querySelector('[data-canvas-outlines]').style.visibility`)
// Whether the app has made its clear stroke on it (that leaves the colour set), and the graphics process is through
// with it: that goes on for some 0.7 s after the page has done with the stroke (a cloud Mac with its caches emptied,
// 2026-12-23: clicked 130 to 560 ms after it, the page stood still for 593 down to 216 ms). What is read back from
// another canvas of the page waits behind it.
const warm = it => it.shell.evaluate(`
  if (document.querySelector('[data-canvas-outlines]').getContext('2d').fillStyle !== 'rgba(0, 0, 0, 0)') return false
  const behind = Object.assign(document.createElement('canvas'), { width: 300, height: 300 }).getContext('2d')
  behind.fillRect(0, 0, 1, 1)
  behind.getImageData(0, 0, 1, 1)
  return true`)

// The page's notes, begun as soon as the app is open: what is done meanwhile counts towards the rest.
export const noteBeats = it => it.shell.evaluate(`if (window.steadyBeats) return
  window.steadyBeats = [performance.now()]
  setInterval(() => window.steadyBeats.push(performance.now()), 5)`)

async function stopAtFirst(it) {
  await noteBeats(it)
  // Who clicks before the app has done its part waits for what is left of it. An app that never does it is found out.
  for (const end = Date.now() + 10000; Date.now() < end && !await warm(it);) await wait(100)
  // A page that stands still answers once it is through; its next note is waited for, which ends the stop.
  const longest = from => it.shell.evaluate(`await new Promise(done => setTimeout(done, 20))
    const beats = window.steadyBeats.filter(time => time >= from)
    return Math.round(Math.max(0, ...beats.slice(1).map((time, i) => time - beats[i])))`, { from })
  // At rest: 1.5 s without a stop.
  const start = await it.shell.evaluate('return window.steadyBeats[0]')
  for (let now = start; now < start + 30000; await wait(100)) {
    now = await it.shell.evaluate('return performance.now()')
    if (now - start > 1500 && await longest(now - 1500) < 100) break
  }
  const pressed = await it.shell.evaluate('return performance.now()')
  await it.shell.click(100, 140)
  await it.until(() => outlines(it), value => value === '', '点方块的边：画出选中框')
  // A stop that counts begins with the click; one of less than this does not count.
  await wait(500)
  return longest(pressed)
}

// A machine busy at that very moment stops the page too: then the app is closed and opened again, and has to do it
// within that. Before the change each opening stopped.
export async function checkFirstSelection(it) {
  const stops = [await stopAtFirst(it)]
  while (stops.at(-1) > MOST && stops.length < OPENINGS) {
    await it.shell.quit()
    await it.open()
    stops.push(await stopAtFirst(it))
  }
  console.log(`NATIVE-CASE shell window 打开应用后第一次选中量了 ${stops.length} 次，各次最长停（毫秒）：${stops.join('、')}`)
  assert.ok(stops.at(-1) <= MOST, `打开应用 ${stops.length} 次，第一次选中都停了 ${MOST} 毫秒以上（各次毫秒）：${stops.join('、')}`)
  // Nothing selected, and the pointer on nothing, which has a line around it too: as the steps after this expect it.
  await it.shell.mouse('move', 700, 500)
  await it.shell.press('Escape', 53)
  await it.until(() => outlines(it), value => value === 'hidden', '按 Esc：选中框收起')
  return stops
}
