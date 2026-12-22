import assert from 'node:assert/strict'

// The hint the arrows bring along a panel the pointer opened, which only the shell gets wrong
// (#776: the system's WebKit does not count the focus they move there as the keyboard's, and the
// hint opened unseen; Playwright's WebKit does count it). The ⋮ panel, two shapes brushed over.
const RIGHT = '\uF703' // the Mac's character for →, its key code 124

const LOOK = `await new Promise(done => setTimeout(done, 300))
  const hint = document.querySelector('.ui-tooltip:not([data-quiet])')
  return { on: document.activeElement.dataset.testid, name: document.activeElement.getAttribute('aria-label'), hint: hint?.textContent ?? null }`

export async function assertArrowHint(shell) {
  await shell.press('v', 9)
  await shell.drag([[60, 60], [300, 200], [600, 300]])
  const button = await shell.evaluate(`const b = document.querySelector('[data-testid="actions-menu.button"]').getBoundingClientRect()
    return [b.x + b.width / 2, b.y + b.height / 2]`)
  await shell.click(...button)
  await new Promise(done => setTimeout(done, 800))
  await shell.press(RIGHT, 124)
  const got = await shell.evaluate(LOOK)
  // The panel closed and nothing chosen again, as before.
  await shell.press('\u001B', 53)
  await shell.press('\u001B', 53)
  assert.ok(got.hint?.includes(got.name), `→ 走到的按钮没出名字提示（#776）：${JSON.stringify(got)}`)
  return got
}
