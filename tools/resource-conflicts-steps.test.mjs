import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { stepLimits } from './renderer-preview/resource-conflicts-steps.mjs'

// #735: a run stopped after three minutes said nothing about the step it was stuck in.
test('资源冲突检查：一步没有回应时，报错说得出是哪个样本、在等什么', async () => {
  const { within, at, here } = stepLimits(20)
  at('video-replace-commit-related')
  assert.equal(here(), 'video-replace-commit-related')
  await assert.rejects(within('两帧画面', new Promise(() => {})), { message: 'video-replace-commit-related：等「两帧画面」0.02 秒没回' })
  assert.equal(await within('读合成板', Promise.resolve(3)), 3)
  await assert.rejects(within('读合成板', Promise.reject(new Error('连接断了'))), { message: '连接断了' })
})
