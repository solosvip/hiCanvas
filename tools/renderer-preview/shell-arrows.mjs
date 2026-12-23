import assert from 'node:assert/strict'

// The hint the arrows bring along a panel the pointer opened, which only the shell gets wrong
// (#776: the system's WebKit does not count the focus they move there as the keyboard's, and the
// hint opened unseen; Playwright's WebKit does count it). The ⋮ panel, two shapes brushed over.
const RIGHT = '\uF703' // the Mac's character for →, its key code 124

const LOOK = `await new Promise(done => setTimeout(done, 300))
  const hint = document.querySelector('.ui-tooltip:not([data-quiet])')
  return { on: document.activeElement.dataset.testid, name: document.activeElement.getAttribute('aria-label'), hint: hint?.textContent ?? null }`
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
  await shell.press(RIGHT, 124)
  const got = await shell.evaluate(LOOK)
  // Back to the panel closed and nothing chosen, as before, for what is run next: Esc puts away the
  // hint first, then the panel, then the choice, so it is pressed until both are so.
  for (let left = 4; left && !await shell.evaluate(CLEAR); left -= 1) {
    await shell.press('\u001B', 53)
    await new Promise(done => setTimeout(done, 300))
  }
  assert.ok(await shell.evaluate(CLEAR), '看完方向键提示，没回到面板关着、什么都没选')
  assert.ok(got.hint?.includes(got.name), `→ 走到的按钮没出名字提示（#776）：${JSON.stringify(got)}`)
  return got
}
