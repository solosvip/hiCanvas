import assert from 'node:assert/strict'
import { atRest, openBy, putAway } from './shell-rest.mjs'

// What the keys bring along a panel the pointer opened, which only the shell gets wrong: the
// system's WebKit does not count the focus a script put there as the keyboard's (Playwright's
// WebKit does). The arrows' hint opened unseen (#776), and Tab, which moves nothing there, drew no
// ring (#800). No ring before a key. The ⋮ panel, two shapes brushed over.
const RIGHT = '\uF703' // the Mac's character for →, its key code 124
const DOWN = '\uF701' // ↓, its key code 125

// What has the focus, its name and the hint in sight.
const LOOK = `const hint = document.querySelector('.ui-tooltip:not([data-quiet])')
  return { on: document.activeElement.dataset.testid, name: document.activeElement.getAttribute('aria-label'), hint: hint?.textContent ?? null }`
// How wide the ring is round what has the focus; null with none.
const RING = `const after = getComputedStyle(document.activeElement, '::after')
  return after.content === 'none' ? null : after.borderTopWidth`
// What there is to put away, '' when nothing: a hint, the panel, and what is chosen (there is nothing to delete then).
const LEFT = `return [document.querySelector('.ui-tooltip:not([data-quiet])') && 'hint',
  document.querySelector('[data-testid="actions-menu.content"]') && 'panel',
  document.querySelector('[data-testid="quick-actions.delete"]').disabled ? '' : 'choice'].filter(Boolean).join()`

export async function assertArrowHint(it) {
  const { shell, until } = it, ring = () => shell.evaluate(RING)
  await shell.press('v', 9)
  await shell.drag([[60, 60], [300, 200], [600, 300]])
  await openBy(it, 'actions-menu.button', '[data-testid="actions-menu.content"]')
  const unkeyed = await ring()
  await shell.press(RIGHT, 124)
  const got = await until(() => shell.evaluate(LOOK), look => look.name && look.hint?.includes(look.name), '→ 走到的按钮出名字提示（#776）')
  await shell.press('\t', 48)
  const tabbed = await until(ring, Boolean, '按 Tab 后焦点上有圈（#800）')
  assert.deepEqual([unkeyed, tabbed], [null, '2px'], '鼠标点开、没按键不出圈，按 Tab 才出（#800）')
  // The panel closed and nothing chosen, as before, for what is run next.
  await putAway(it, LEFT, '方向键提示、面板和选中的')
  return { ...got, ring: tabbed }
}

// The grid of more tools, opened by the pointer: ↓ brings the rings, → moves along it, and the tool
// it is on is ringed (#816). The board's menus are ringed by the same rule. Nothing is chosen.
export async function assertGridRing(it) {
  const { shell, until } = it, on = () => shell.evaluate(LOOK), grid = '[data-testid="tools.more-content"]'
  await openBy(it, 'tools.more-button', grid)
  const before = await on()
  await shell.press(DOWN, 125)
  await shell.press(RIGHT, 124)
  const got = await until(on, look => look.on !== before.on, '方向键走到另一格')
  await atRest(shell)
  const ring = await shell.evaluate(RING)
  assert.equal(ring, '2px', `鼠标点开「更多工具」，方向键挪到的那一格没有圈（#816）：${JSON.stringify(got)}`)
  await putAway(it, `return !document.querySelector('${grid}') ? '' : document.querySelector('.ui-tooltip:not([data-quiet])') ? 'hint' : 'grid'`,
    '「更多工具」')
  return { ...got, ring }
}
