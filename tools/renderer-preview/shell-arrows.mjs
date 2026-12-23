import assert from 'node:assert/strict'

// What the keys bring along a panel the pointer opened, which only the shell gets wrong: the
// system's WebKit does not count the focus a script put there as the keyboard's (Playwright's
// WebKit does). The arrows' hint opened unseen (#776), and Tab, which moves nothing there, drew no
// ring (#800). No ring before a key. The ⋮ panel, two shapes brushed over.
const RIGHT = '\uF703' // the Mac's character for →, its key code 124
const DOWN = '\uF701' // ↓, its key code 125

const LOOK = `await new Promise(done => setTimeout(done, 300))
  const hint = document.querySelector('.ui-tooltip:not([data-quiet])')
  return { on: document.activeElement.dataset.testid, name: document.activeElement.getAttribute('aria-label'), hint: hint?.textContent ?? null }`
// How wide the ring is round what has the focus; null with none.
const RING = `await new Promise(done => setTimeout(done, 300))
  const after = getComputedStyle(document.activeElement, '::after')
  return after.content === 'none' ? null : after.borderTopWidth`
// The panel closed and nothing chosen: nothing to delete.
const CLEAR = `return !document.querySelector('[data-testid="actions-menu.content"]')
  && document.querySelector('[data-testid="quick-actions.delete"]').disabled`

export async function assertArrowHint(shell) {
  await shell.press('v', 9)
  await shell.drag([[60, 60], [300, 200], [600, 300]])
  const button = await shell.evaluate(`const b = document.querySelector('[data-testid="actions-menu.button"]').getBoundingClientRect()
    return [b.x + b.width / 2, b.y + b.height / 2]`)
  await shell.click(...button)
  await new Promise(done => setTimeout(done, 800))
  const unkeyed = await shell.evaluate(RING)
  await shell.press(RIGHT, 124)
  const got = await shell.evaluate(LOOK)
  await shell.press('\t', 48)
  const tabbed = await shell.evaluate(RING)
  // Back to the panel closed and nothing chosen, as before, for what is run next: Esc puts away the
  // hint first, then the panel, then the choice, so it is pressed until both are so.
  for (let left = 4; left && !await shell.evaluate(CLEAR); left -= 1) {
    await shell.press('\u001B', 53)
    await new Promise(done => setTimeout(done, 300))
  }
  assert.ok(await shell.evaluate(CLEAR), '看完方向键提示，没回到面板关着、什么都没选')
  assert.ok(got.hint?.includes(got.name), `→ 走到的按钮没出名字提示（#776）：${JSON.stringify(got)}`)
  assert.deepEqual([unkeyed, tabbed], [null, '2px'], '鼠标点开、没按键不出圈，按 Tab 才出（#800）')
  return { ...got, ring: tabbed }
}

// The grid of more tools, opened by the pointer: ↓ brings the rings, → moves along it, and the tool
// it is on is ringed (#816). The board's menus are ringed by the same rule. Nothing is chosen.
export async function assertGridRing(shell) {
  const button = await shell.evaluate(`const b = document.querySelector('[data-testid="tools.more-button"]').getBoundingClientRect()
    return [b.x + b.width / 2, b.y + b.height / 2]`)
  await shell.click(...button)
  await new Promise(done => setTimeout(done, 800))
  await shell.press(DOWN, 125)
  await shell.press(RIGHT, 124)
  const got = await shell.evaluate(LOOK)
  const ring = await shell.evaluate(RING)
  for (let left = 4; left && await shell.evaluate(`return !!document.querySelector('[data-testid="tools.more-content"]')`); left -= 1) {
    await shell.press('\u001B', 53)
    await new Promise(done => setTimeout(done, 300))
  }
  assert.equal(ring, '2px', `鼠标点开「更多工具」，方向键挪到的那一格没有圈（#816）：${JSON.stringify(got)}`)
  return { ...got, ring }
}
