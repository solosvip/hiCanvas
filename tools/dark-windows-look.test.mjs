import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'
import { judge, look } from './renderer-preview/dark-windows-look.mjs'

// A page showing one window, dark, that puts another like it in its place after each thing asked of it, as the
// app does when the board's code arrives while it opens. Off the page an element has no size and no style.
function changingPage() {
  const windowOf = () => ({ tagName: 'P', parentElement: null, childNodes: [{ nodeType: 3, textContent: '正在加载画布…' }],
    querySelectorAll: () => [], closest: () => null, getClientRects() { return this === shown ? [{}] : [] } })
  let shown = windowOf()
  const getComputedStyle = element => element === shown
    ? { backgroundColor: 'rgb(16, 16, 17)', color: 'rgb(200, 200, 205)', fontSize: '14px', fontWeight: '400', visibility: 'visible' }
    : { backgroundColor: '', color: '', fontSize: '', fontWeight: '', visibility: '' }
  const ask = (code, more) => {
    const answer = runInNewContext(code, { document: { querySelectorAll: () => [shown] }, getComputedStyle, ...more })
    shown = windowOf()
    return answer
  }
  return {
    evaluate: async code => ask(code),
    // Playwright's: one trip to find, another to run the function on what was found.
    locator: () => ({ evaluateAll: async run => ask(`(${run})(found)`, { found: ask('document.querySelectorAll()') }) }),
  }
}

test('深色窗口检查：找和量在页面里一趟做完，页面中途换了一屏也量得准（#861）', async () => {
  const [seen] = await look(changingPage(), '.cowart-status')
  assert.ok(seen.ground < 0.06, `量到的底色亮度 ${seen.ground}`)
  assert.equal(seen.count, 1)
  const [gone] = await changingPage().locator('.cowart-status').evaluateAll(judge)
  assert.deepEqual([gone.ground, gone.count], [1, 0], '分两趟的量到已经拿掉的那个，当成白底')
})
