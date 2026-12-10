import '../test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { gesturePlan, parseShellPerfOptions } from './shell-gestures.mjs'

test('外壳帧率工具的选项：默认三档各三轮，端口必须自己给、避开用户的服务', () => {
  assert.deepEqual(parseShellPerfOptions(['--port', '43329']), { sizes: [500, 2000, 5000], runs: 3, durationMs: 2500, port: 43329, loadNote: '' })
  assert.deepEqual(parseShellPerfOptions(['--port', '43329', '--sizes', '5000', '--runs', '1', '--load-note', '空闲']).sizes, [5000])
  assert.throws(() => parseShellPerfOptions([]), /登记端口/)
  for (const port of ['43218', '43219', '80', 'x']) assert.throws(() => parseShellPerfOptions(['--port', port]), /登记端口/)
  assert.throws(() => parseShellPerfOptions(['--port', '43329', '--sizes', '0']), /--sizes/)
  assert.throws(() => parseShellPerfOptions(['--port', '43329', '--runs', '11']), /--runs/)
  assert.throws(() => parseShellPerfOptions(['--port', '43329', '--duration-ms', '100']), /--duration-ms/)
  // An option it does not know, or one without its value, stops it before anything starts.
  assert.throws(() => parseShellPerfOptions(['--port', '43329', '--help']), /用法/)
  assert.throws(() => parseShellPerfOptions(['--port']), /用法/)
})

test('平移和缩放：每秒 120 下滚轮，每四分之一秒掉头，缩放按住 Control', () => {
  const pan = gesturePlan('pan', { x: 640, y: 400 }, 1000), zoom = gesturePlan('zoom', { x: 640, y: 400 }, 1000)
  assert.equal(pan.steps.length, 120)
  assert.equal(pan.release, null)
  assert.deepEqual(pan.steps[0], { method: 'wheel', params: { x: 640, y: 400, deltaX: 0, deltaY: 6, modifiers: [] } })
  assert.deepEqual(pan.steps.map(step => Math.sign(step.params.deltaY)).filter((way, i, all) => i && way !== all[i - 1]).length, 3)
  assert.ok(zoom.steps.every(step => step.method === 'wheel' && step.params.modifiers[0] === 'control' && Math.abs(step.params.deltaY) === 4))
})

test('拖动：在形状上按下，沿 100×70 的斜线来回，松手另算，等帧数记完再发', () => {
  const { steps, release } = gesturePlan('drag', { x: 300, y: 200 }, 2500)
  assert.equal(steps.length, 300)
  assert.deepEqual(steps[0].params, { x: 300, y: 200, type: 'down', modifiers: [] })
  assert.ok(steps.slice(1).every(step => step.params.type === 'drag'))
  assert.deepEqual(steps[30].params, { x: 400, y: 270, type: 'drag', modifiers: [] })
  assert.deepEqual(steps[60].params, { x: 300, y: 200, type: 'drag', modifiers: [] })
  assert.deepEqual(release, { method: 'mouse', params: { x: steps.at(-1).params.x, y: steps.at(-1).params.y, type: 'up', modifiers: [] } })
  assert.throws(() => gesturePlan('resize', { x: 0, y: 0 }, 1000), /不认识/)
})
