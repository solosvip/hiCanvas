import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { sliderSteps } from '../ui/slider-steps.js'

// #443: Radix's slider says a key's value is settled before it says it changed, a drag's after each
// change; the sliders (crop zoom, opacity) take both as moves, then one settling.
function slider() {
  const said = [], waiting = []
  const steps = sliderSteps(() => ({ move: v => said.push(['move', v]), settle: v => said.push(['settle', v]), drop: () => said.push(['drop']) }),
    run => waiting.push(run))
  const letGo = () => { steps.onPointerUp(); waiting.splice(0).forEach(run => run()) }
  return { steps, said, letGo }
}

test('按键：滑块先报「定了」再报改动，只算一次定下，不再挪', () => {
  const { steps, said } = slider()
  steps.onValueCommit([1]); steps.onValueChange([1])
  steps.onValueCommit([2]); steps.onValueChange([2])
  assert.deepEqual(said, [['settle', [1]], ['settle', [2]]])
})

test('拖动：每次改动都挪，松手定一次；之后按键照样只定一次', () => {
  const { steps, said, letGo } = slider()
  steps.onValueChange([10]); steps.onValueChange([20]); steps.onValueCommit([20]); letGo()
  steps.onValueCommit([21]); steps.onValueChange([21])
  assert.deepEqual(said, [['move', [10]], ['move', [20]], ['settle', [20]], ['settle', [21]]])
})

test('拖出去又拖回原处松手（滑块不报「定了」）：放下这一次，不留着没结束', () => {
  const { steps, said, letGo } = slider()
  steps.onValueChange([10]); steps.onValueChange([0]); letGo()
  assert.deepEqual(said, [['move', [10]], ['move', [0]], ['drop']])
  letGo()
  steps.onValueCommit([1]); steps.onValueChange([1])
  assert.deepEqual(said.slice(3), [['settle', [1]]], '点一下没挪不算；之后按键照常')
})
