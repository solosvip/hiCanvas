import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createAsPressed } from '../src/new-editor/as-pressed.js'

// A page in the Swift shell, whose bridge has the shell send the event of PageBridge.pressed (#835): `pressing` is
// true while that script runs, as the person's input is to WebKit.
function shellPage({ sends = true } = {}) {
  const view = new EventTarget(), page = { view, pressing: false, asked: 0 }
  view.hiCanvasDesktop = {
    async asPressed() {
      page.asked++
      await null
      page.pressing = true
      try { if (sends) view.dispatchEvent(new Event('hicanvas-pressed')) } finally { page.pressing = false }
    },
  }
  return page
}

test('只许人按键时做的事，外壳里请外壳跑一下，就在那一刻做；结果和报错都交回来（#835）', async () => {
  const page = shellPage(), asPressed = createAsPressed(page.view), seen = []
  assert.equal(await asPressed(() => { seen.push(page.pressing); return 'done' }), 'done')
  assert.equal(await asPressed(async () => { seen.push(page.pressing); await null; return 'later' }), 'later')
  await assert.rejects(asPressed(() => { throw new Error('synthetic') }), /synthetic/)
  assert.deepEqual([seen, page.asked], [[true, true], 3])
  // Each is done once: what the shell runs for the next does not do the last again.
  await asPressed(() => {})
  assert.equal(seen.length, 2)
})

test('两件一起请外壳，各做一次', async () => {
  const page = shellPage(), asPressed = createAsPressed(page.view), done = []
  await Promise.all(['字', '图'].map(what => asPressed(() => { done.push([what, page.pressing]) })))
  assert.deepEqual(done, [['字', true], ['图', true]])
})

test('外壳没跑成就报错，不当成做好了；没有外壳时直接做', async () => {
  let done = 0
  await assert.rejects(createAsPressed(shellPage({ sends: false }).view)(() => { done++ }), /as-pressed/)
  assert.equal(done, 0)
  assert.equal(createAsPressed(new EventTarget())(() => { done++; return 'here' }), 'here')
  assert.equal(done, 1)
})
