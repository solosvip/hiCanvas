import './test-sandbox.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { informalReports, rules, summaryTable, voidedSamples, waitForQuiet } from './perf-window.mjs'

test('性能正式测量的时段规则是用户 2026-12-08 定的数：开跑不超过 12，样本超过 15 作废，等 48 小时', () => {
  assert.deepEqual({ ...rules }, { startLoad: 12, voidLoad: 15, giveUpHours: 48, pollSeconds: 60 })
})

test('开跑前负载超过 15 的样本、没记负载的样本都让这一批作废，正好 15 的不算', () => {
  const samples = [
    { renderer: 'legacy', count: 500, repeat: 1, loadBefore: [15, 9, 8] },
    { renderer: 'preview', count: 500, repeat: 1, loadBefore: [15.2, 9, 8] },
    { renderer: 'legacy', count: 2000, repeat: 2 },
    { renderer: 'preview', count: 2000, repeat: 2, loadBefore: [3.1, 4, 5] },
  ]
  assert.deepEqual(voidedSamples(samples), [
    { renderer: 'preview', count: 500, repeat: 1, load: 15.2 },
    { renderer: 'legacy', count: 2000, repeat: 2, load: null },
  ])
})

test('负载降到 12 以下就开跑；一直降不下来，到点就放弃，中间每分钟看一次', async () => {
  const loads = [20, 13, 12], slept = [], logs = []
  let clock = 0
  const sleep = async ms => { slept.push(ms); clock += ms }
  const quiet = await waitForQuiet({ load: () => loads.shift(), sleep, now: () => clock, deadline: 10 * 60_000, log: line => logs.push(line) })
  assert.equal(quiet, true)
  assert.deepEqual(slept, [60_000, 60_000])
  assert.equal(logs.length, 1, '只在开始等的时候说一次')

  clock = 0
  const never = await waitForQuiet({ load: () => 30, sleep: async ms => { clock += ms }, now: () => clock, deadline: 3 * 60_000, log: () => {} })
  assert.equal(never, false)
})

test('汇总表写出每档打开、平移、缩放、拖动的新旧比值和结论', () => {
  const table = summaryTable('混合元素', { comparisons: [
    { count: 2000, openRatio: 0.969, panPaintRatio: 0.6457, zoomPaintRatio: 0.9946, dragPaintRatio: 1.025, pass: false, basis: '3-round median' },
  ] })
  assert.match(table, /^### 混合元素/)
  assert.match(table, /\| 2000 \| 96\.9% \| 64\.6% \| 99\.5% \| 102\.5% \| 不达标 \| 3-round median \|/)
})

test('正式批次要求两套工具的报告都自称正式；开发服务器上测的或没写的都点名退回（#585）', () => {
  const report = formal => ({ metadata: formal === undefined ? {} : { formal } })
  assert.deepEqual(informalReports([{ title: '混合元素', report: report(true) }, { title: '笔迹', report: report(true) }]), [])
  assert.deepEqual(informalReports([{ title: '混合元素', report: report(false) }, { title: '笔迹', report: report(undefined) }]), ['混合元素', '笔迹'])
})
