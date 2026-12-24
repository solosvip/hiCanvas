import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { untilDrawn } from './renderer-preview/wait-ready.mjs'

// A page that answers each ask with the next of `answers`, and the last from then on.
function page(...answers) {
  const asked = []
  const evaluate = async code => { asked.push(code); return answers[Math.min(asked.length, answers.length) - 1] }
  return { asked, evaluate }
}

test('等画好：页面还没有、还没画好时接着等，画好了就走；只问画好没有，不读整块画板 (#918)', async () => {
  const slow = page(undefined, { ready: false, error: null, lastError: null }, { ready: true, error: null, lastError: null })
  await untilDrawn(slow.evaluate)
  assert.equal(slow.asked.length, 3)
  assert.ok(slow.asked.every(code => code.includes('readiness()') && !code.includes('getState')))
})

test('等画好：页面出错照样当场报出来，一直画不好照样超时 (#918)', async () => {
  await assert.rejects(untilDrawn(page({ ready: false, error: '夹具坏了' }).evaluate), /夹具坏了/)
  await assert.rejects(untilDrawn(page({ ready: true, error: null, lastError: { message: '保存没成' } }).evaluate), /保存没成/)
  await assert.rejects(untilDrawn(page({ ready: false }).evaluate, 30), /超时/)
})
