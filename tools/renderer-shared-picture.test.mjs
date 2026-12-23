import './test-sandbox.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { sharePicture } from '../renderer/shared-picture.js'

// A page that makes pictures and keeps them in `made`, and a clock whose `pass` ends the change under way.
function page() {
  const made = [], waiting = []
  class Picture extends EventTarget {
    src = null
    removeAttribute(name) { this[name] = null }
  }
  return {
    made,
    share: src => sharePicture({ createElement: () => made[made.push(new Picture()) - 1] }, src, act => { waiting.push(act) }),
    pass: () => { for (const act of waiting.splice(0)) act() },
  }
}

test('停着的动图换到另一段：先拆后放的那一下原图还在手上，新的当场画得出来，不闪（#836）', () => {
  const { made, share, pass } = page()
  const [before, leave] = share('/moved.gif')
  leave()
  const [after, leaveAgain] = share('/moved.gif')
  assert.equal(after, before)
  pass()
  assert.equal(before.src, '/moved.gif')
  leaveAgain()
  pass()
  assert.equal(before.src, null)
  assert.notEqual(share('/moved.gif')[0], before)
  assert.equal(made.length, 2)
})

test('几处画同一张动图只取一份，最后一处走了才放（#836）', () => {
  const { made, share, pass } = page()
  const leaves = Array.from({ length: 3 }, () => share('/shared.gif')[1])
  assert.equal(made.length, 1)
  leaves[0]()
  leaves[1]()
  pass()
  assert.equal(made[0].src, '/shared.gif')
  leaves[2]()
  pass()
  assert.equal(made[0].src, null)
})

test('没取到的图不往下传：再要一次就重新取，先前那处走了也不连累新的（#836）', () => {
  const { made, share, pass } = page()
  const [broken, leave] = share('/late.gif')
  broken.dispatchEvent(new Event('error'))
  const [again] = share('/late.gif')
  assert.notEqual(again, broken)
  leave()
  pass()
  assert.equal(again.src, '/late.gif')
  assert.equal(share('/late.gif')[0], again)
  assert.equal(made.length, 2)
})
