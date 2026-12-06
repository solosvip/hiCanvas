import { still } from './steps.mjs'
import { readMediaMenu, toolbarSteps } from './image-toolbar-scenario.mjs'

// The toolbar over a chosen video (#443), met the way a person meets it, on the board
// readings-check.mjs lays out with a video (`videos`: a synthetic colour grid with a file of its own,
// below the three shapes): nothing chosen, no toolbar; the video chosen, where the toolbar is painted
// and placed over it, its buttons as they look, the hint over each; its description written, its
// field and 确定, Enter keeping it, Esc leaving it as it was, a press on the board ending it; what
// 下载原图 hands the window (the address and the name; nothing is saved) and the file chooser 替换
// opens (caught before it opens); the right-click menu on it and its 下载原图 (#506); the video's own
// controls taken by a double press; the video dragged; locked. In both themes. The same steps run on the old interface, for the readings kept in
// video-toolbar-readings.json, and on the new editor, checked against them; the page is read with the
// image toolbar's helpers (image-toolbar-scenario.mjs), parts found by the old app's test ids.
const clip = [920, 690], away = [700, 120]
const buttons = ['tool.video-replace', 'tool.video-download', 'tool.video-alt-text']

export async function readVideoToolbar(driver, { theme = 'light' } = {}) {
  const r = {}, { read, steps, key, choose, at, press } = toolbarSteps(driver)
  const type = async text => { await driver.cdp('Input.insertText', { text }); await still(driver) }
  await steps.start(theme, away); await still(driver)
  r.none = await read('t => t.bar()')
  await choose(clip)
  r.chosen = { bar: await read('t => t.bar()'), looks: await read('t => t.looks()'), placed: await read('t => t.placed()') }
  r.hints = {}
  for (const id of buttons) {
    await steps.move(await at(id), 1100)
    r.hints[id] = await read(`t => t.tooltip(${JSON.stringify(id)})`)
  }
  await steps.move(away)
  await still(driver)

  // The description: written and kept by Enter, written again and left by Esc, then written again and
  // left by a press on the board (whether it is kept is read as it is opened once more).
  await press('tool.video-alt-text')
  r.alt = { bar: await read('t => t.bar()'), field: await read('t => t.field()') }
  await type('A colour grid')
  r.alt.typed = await read('t => t.field()')
  await key('Enter')
  r.alt.entered = { bar: await read('t => t.bar()'), active: await read('t => t.active()') }
  await press('tool.video-alt-text')
  r.alt.again = await read('t => t.field()')
  await type(' again')
  await key('Escape')
  r.alt.escaped = { bar: await read('t => t.bar()'), active: await read('t => t.active()') }
  await press('tool.video-alt-text')
  r.alt.kept = await read('t => t.field()')
  await type('Pressed away')
  await choose(away)
  r.alt.outside = await read('t => t.shown()')
  await choose(clip)
  await press('tool.video-alt-text')
  r.alt.afterOutside = await read('t => t.field()?.value')
  await key('Escape')

  // What 下载原图 and 替换 hand the window.
  await read('t => t.catchHandOffs()')
  await choose(away); await choose(clip)
  await press('tool.video-download')
  await press('tool.video-replace')
  r.handed = await read('t => t.handed()')
  r.handedActive = await read('t => t.active()')
  await choose(away)
  r.menu = await readMediaMenu(driver, clip)

  // A double press takes the video's own controls: whether the toolbar stays, and after Esc.
  await choose(away)
  for (const clickCount of [1, 2]) {
    await driver.mouse('mousePressed', ...clip, { clickCount }); await driver.mouse('mouseReleased', ...clip, { clickCount })
  }
  await steps.move(away); await still(driver)
  r.controls = [await read('t => t.shown()')]
  await key('Escape')
  r.controls.push(await read('t => t.shown()'))

  // Dragged: gone while it moves, back once let go; then undone.
  await choose(away); await choose(clip)
  await driver.mouse('mouseMoved', ...clip); await driver.mouse('mousePressed', ...clip)
  for (let step = 1; step <= 4; step++) { await driver.mouse('mouseMoved', clip[0] + step * 10, clip[1], { buttons: 1 }); await driver.wait(60) }
  await driver.wait(300)
  r.dragged = [await read('t => t.shown()')]
  await driver.mouse('mouseReleased', clip[0] + 40, clip[1]); await still(driver)
  r.dragged.push(await read('t => t.shown()'))
  await steps.letter('z', 4); await still(driver)

  // Locked (⇧L lets it go), then chosen with the right button for its menu: no toolbar.
  await choose(away); await choose(clip)
  await steps.letter('l', 8); await still(driver)
  r.locked = [await read('t => t.shown()')]
  await steps.rightClick(clip); await still(driver)
  r.locked.push(await read('t => t.shown()'))
  await key('Escape'); await choose(away)
  return r
}
