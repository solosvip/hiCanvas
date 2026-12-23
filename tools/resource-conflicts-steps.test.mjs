import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'
import { pageDoing, stepLimits } from './renderer-preview/resource-conflicts-steps.mjs'

// #735: a run stopped after three minutes said nothing about the step it was stuck in.
test('资源冲突检查：一步没有回应时，报错说得出是哪个样本、在等什么', async () => {
  const { within, at, here } = stepLimits(20)
  at('video-replace-commit-related')
  assert.equal(here(), 'video-replace-commit-related')
  await assert.rejects(within('两帧画面', new Promise(() => {})), { message: 'video-replace-commit-related：等「两帧画面」0.02 秒没回' })
  assert.equal(await within('读合成板', Promise.resolve(3)), 3)
  await assert.rejects(within('读合成板', Promise.reject(new Error('连接断了'))), { message: '连接断了' })
})

test('资源冲突检查：卡住时说得出页面还出不出画面、视频停在哪', async () => {
  const video = { readyState: 4, seeking: true, paused: true, currentTime: 0.5 }
  const document = { visibilityState: 'visible', activeElement: { outerHTML: '<div id="canvas"></div>' },
    querySelectorAll: selector => selector === 'video' ? [video] : [] }
  const ask = async requestAnimationFrame => JSON.parse(JSON.stringify(
    await runInNewContext(pageDoing(10), { document, requestAnimationFrame, setTimeout, clearTimeout })))
  assert.deepEqual(await ask(frame => setTimeout(frame, 0)), { frames: '照常出帧', shown: 'visible', focus: '<div id="canvas"></div>',
    dialogs: 0, videos: [{ readyState: 4, seeking: true, paused: true, time: 0.5 }] })
  assert.equal((await ask(() => {})).frames, '0.01 秒没有出一帧画面')
})
