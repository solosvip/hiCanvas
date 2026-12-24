import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { checkClipPixels, waits } from './renderer-preview/clip-pixel-guard.mjs'

// A one-pixel page whose rounds are scripted: what the clipped frame and the control (the
// same frame drawn again) show against the first frame, which is always 80 (#283). They stand further from it than a
// Linux machine lets off (`pathSteps`), so the tests say the same on any machine.
// The page has no picture on it (`rasters: 0`), so the guard waits for nothing to arrive late.
function scripted(plan) {
  let round = -1, mode = -1
  return {
    rounds: () => round + 1,
    async executeJavaScript(code) {
      if (code.includes('module.beginClipPixelProbe')) {
        round++; mode = -1
        return { viewport: { width: 1, height: 1 }, rasters: 0, semiShapes: [], opaqueBoxes: [] }
      }
      if (code.includes('module.endClipPixelProbe')) return true
      if (code.includes('module.setClipPixelMode')) mode++
      if (code.includes('module.readOpaqueEdgeCandidates')) return { candidates: [], rejected: [] }
    },
    async capturePage() {
      const { clipped = 80, control = 80 } = plan[Math.min(round, plan.length - 1)], bytes = Buffer.alloc(4, [80, clipped, control][mode])
      return { getSize: () => ({ width: 1, height: 1 }), toBitmap: () => bytes, toPNG: () => Buffer.from('frame') }
    },
  }
}

test('a steady control and a changed picture fail at once, as clipping', async () => {
  const page = scripted([{ clipped: 110 }])
  await assert.rejects(checkClipPixels(page), error => {
    assert.match(error.message, /并集以外/)
    assert.doesNotMatch(error.message, /画面自己不稳/)
    assert.equal(error.unstable, undefined)
    return true
  })
  assert.equal(page.rounds(), 1)
})

test('a round whose control moved is taken again, and a steady pass then passes', async () => {
  const page = scripted([{ clipped: 110, control: 120 }, {}])
  const result = await checkClipPixels(page)
  assert.equal(page.rounds(), 2)
  assert.equal(result.clipped.opaque.changedPixels, 0)
})

test('a changed picture after a moving control still fails once the control holds still', async () => {
  const page = scripted([{ clipped: 110, control: 120 }, { clipped: 110 }])
  await assert.rejects(checkClipPixels(page), error => !error.unstable && /并集以外/.test(error.message))
  assert.equal(page.rounds(), 2)
})

test('a control that never holds still is reported as the picture, with each round\'s control', async () => {
  const page = scripted([{ clipped: 110, control: 130 }])
  await assert.rejects(checkClipPixels(page), error => {
    assert.match(error.message, /画面自己不稳.*连续 3 轮/)
    const controls = JSON.parse(error.message.match(/每轮对照差值 (\[.*\])；最后一轮/)[1])
    assert.deepEqual(controls.map(control => control.opaque), Array(3).fill({ changedPixels: 1, maximumChannelDelta: 50 }))
    assert.equal(error.unstable, true)
    assert.equal(error.clipPixels.clipped.opaque.changedPixels, 1)
    return true
  })
  assert.equal(page.rounds(), 3)
})

test('a pass is a pass even when the control moved; one round can be asked for', async () => {
  const steady = scripted([{ control: 120 }])
  await checkClipPixels(steady)
  assert.equal(steady.rounds(), 1)
  const once = scripted([{ clipped: 110, control: 120 }])
  await assert.rejects(checkClipPixels(once, undefined, { rounds: 1 }), error => error.unstable === true && !!error.clipPixels)
  assert.equal(once.rounds(), 1)
})

test('画板上没有图片时，Linux 上每张截图前不等；GitHub 的 Mac 上照旧等，那里刚重画过的图案填充会来回变 (#918)', () => {
  assert.deepEqual([waits(0, 'linux'), waits(3, 'linux'), waits(0, 'darwin'), waits(undefined, 'linux')], [false, true, true, true])
})
