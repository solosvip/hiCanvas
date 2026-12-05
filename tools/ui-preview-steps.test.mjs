import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { centre, pointerSteps } from './ui-preview/steps.mjs'

// #471: the pointer and keys the interface scenarios share send what each of them sent before, and
// wait as long after as the scenario says (its old readings were taken so).
const recorder = () => {
  const calls = []
  const driver = {
    key: async (...args) => { calls.push(['key', ...args]) }, wait: async ms => { calls.push(['wait', ms]) },
    mouse: async (...args) => { calls.push(['mouse', ...args]) }, click: async (...args) => { calls.push(['click', ...args]) },
  }
  return { calls, driver }
}

test('按键：名字对上窗口的键码和代码，按完等场景给的时长；没登记的键直接报错', async () => {
  const { calls, driver } = recorder(), steps = pointerSteps(driver, { key: 250, letter: 500 })
  await steps.key('ArrowDown'); await steps.key('.', 4); await steps.letter('r'); await steps.letter('1', 8)
  assert.deepEqual(calls, [
    ['key', 'ArrowDown', 'ArrowDown', 0, { vk: 40 }], ['wait', 250], ['key', '.', 'Period', 4, { vk: 190 }], ['wait', 250],
    ['key', 'r', 'KeyR', 0, { vk: 82 }], ['wait', 500], ['key', '1', 'Digit1', 8, { vk: 49 }], ['wait', 500],
  ])
  await assert.rejects(steps.key('F13'), /没有登记的键/)
})

test('不给时长就不另等；左键、右键、开头的主题照原来的走法', async () => {
  const { calls, driver } = recorder(), steps = pointerSteps(driver)
  await steps.key('Tab', 8); await steps.choose([10, 20], 8); await steps.rightClick([30, 40]); await steps.start('dark', [1300, 300])
  assert.deepEqual(calls, [
    ['key', 'Tab', 'Tab', 8, { vk: 9 }],
    ['mouse', 'mouseMoved', 10, 20], ['mouse', 'mousePressed', 10, 20, { modifiers: 8 }], ['mouse', 'mouseReleased', 10, 20, { modifiers: 8 }], ['wait', 400],
    ['mouse', 'mouseMoved', 30, 40], ['mouse', 'mousePressed', 30, 40, { button: 'right', buttons: 2 }],
    ['mouse', 'mouseReleased', 30, 40, { button: 'right', buttons: 0 }], ['wait', 500],
    ['click', 1300, 300], ['key', '/', 'Slash', 4, { vk: 191 }], ['wait', 600], ['mouse', 'mouseMoved', 1300, 300], ['wait', 250],
  ])
  assert.deepEqual(centre([10, 20, 30, 40]), [25, 40])
})
