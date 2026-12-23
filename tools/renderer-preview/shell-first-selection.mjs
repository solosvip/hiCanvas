import assert from 'node:assert/strict'

// #845: the first thing selected after the app opens, in the Swift shell itself. The page stood still for about a
// second (698 to 1514 ms on a cloud Mac) while the outline canvas got its graphics process and its layer, which only
// the shell's WebKit does; brought up beforehand (renderer/outline-warm-up.js), 77 ms at most. Run by
// ./shell-input-check.mjs before anything else on its board, by square a's left edge at (100, 140). The page notes the
// time every 5 ms: a stop is what lies between two of them.
const MOST = 400, OPENINGS = 3
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
// Whether anything is drawn on the outline canvas: '' when there is, 'hidden' when not.
const outlines = it => it.shell.evaluate(`return document.querySelector('[data-canvas-outlines]').style.visibility`)

async function stopAtFirst(it) {
  const longest = from => it.shell.evaluate(`const beats = window.steadyBeats.filter(time => time >= from)
    return Math.round(Math.max(0, ...beats.slice(1).map((time, i) => time - beats[i])))`, { from })
  const start = await it.shell.evaluate(`const beats = window.steadyBeats = [performance.now()]
    setInterval(() => beats.push(performance.now()), 5)
    return beats[0]`)
  // As a person finds it: opened and at rest, 1.5 s without a stop. The app does its part after half a second of that.
  for (let now = start; now < start + 20000;) {
    await wait(300)
    now = await it.shell.evaluate('return performance.now()')
    if (now - start > 1500 && await longest(now - 1500) < 100) break
  }
  const pressed = await it.shell.evaluate('return performance.now()')
  await it.shell.click(100, 140)
  await it.until(() => outlines(it), value => value === '', '点方块的边：画出选中框')
  await wait(1000)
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
  if (stops.length > 1) console.log(`NATIVE-CASE shell-input 打开应用后第一次选中量了 ${stops.length} 次，各次最长停（毫秒）：${stops.join('、')}`)
  assert.ok(stops.at(-1) <= MOST, `打开应用 ${stops.length} 次，第一次选中都停了 ${MOST} 毫秒以上（各次毫秒）：${stops.join('、')}`)
  // Nothing selected, and the pointer on nothing, which has a line around it too: as the steps after this expect it.
  await it.shell.mouse('move', 700, 500)
  await it.shell.press('Escape', 53)
  await it.until(() => outlines(it), value => value === 'hidden', '按 Esc：选中框收起')
  return stops
}
