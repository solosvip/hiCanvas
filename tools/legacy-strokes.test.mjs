import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { getStrokeGeometry } from '../renderer/stroke-geometry.js'

// What the legacy editor painted and measured for these strokes (#378, #390), read back
// from it while running: its SVG paths, the points it measures by, its box and hover line.
// Pen, marker and highlighter; every size, scale and stretch; dots, taps, closed loops,
// straight pieces (with a stylus too: alone, between pieces, ends pressed differently, a
// start pressed harder before one), unfinished strokes and the trimmed ends. The legacy editor rounds the
// measured points to 4 decimals; paths are compared number by number to that precision.
const { cases } = JSON.parse(readFileSync(new URL('./fixtures/legacy-strokes.json', import.meta.url), 'utf8'))
const TOLERANCE = 1.01e-4
const joined = chunks => chunks.join(' ')
const tokens = path => path.match(/[A-Za-z]|-?\d*\.?\d+(?:e-?\d+)?/g)

function samePath(actual, expected, what) {
  const a = tokens(actual), b = tokens(expected)
  assert.equal(a.length, b.length, `${what}：路径长度 ${actual.slice(0, 80)} ≠ ${expected.slice(0, 80)}`)
  a.forEach((token, i) => {
    if (Number.isNaN(+token) || Number.isNaN(+b[i])) assert.equal(token, b[i], `${what}：第 ${i} 个记号`)
    else assert.ok(Math.abs(+token - +b[i]) <= TOLERANCE, `${what}：第 ${i} 个数 ${token} ≠ ${b[i]}`)
  })
}

for (const legacy of cases) test(`和旧版一样：${legacy.name}`, () => {
  const shape = { id: legacy.id, type: legacy.type, props: { ...legacy.props, segments: legacy.segments } }
  const geometry = getStrokeGeometry(shape), painted = [geometry.fillPath, ...geometry.ink.paths].filter(Boolean)
  assert.equal(painted.length, legacy.paths.length, '画出来的路径条数')
  painted.forEach((path, i) => samePath(path, joined(legacy.paths[i]), `路径 ${i}`))
  if (legacy.hover && !geometry.dot) samePath(geometry.centerPath, joined(legacy.hover), '悬停线')
  if (legacy.vertices) {
    assert.equal(geometry.measured.length, legacy.vertices.length, '量的点数')
    geometry.measured.forEach((p, i) => assert.ok(Math.hypot(p.x - legacy.vertices[i][0], p.y - legacy.vertices[i][1]) <= TOLERANCE,
      `量的第 ${i} 个点 ${p.x},${p.y} ≠ ${legacy.vertices[i]}`))
  }
  if (legacy.bounds) {
    const { x, y, w, h } = geometry.bounds
    ;[x, y, w, h].forEach((value, i) => assert.ok(Math.abs(value - legacy.bounds[i]) <= TOLERANCE, `外框 ${[x, y, w, h]} ≠ ${legacy.bounds}`))
  }
})

// Legacy writes a dot's circle at full precision. At the default pressure 0.5 the stylus
// width is pinned to legacy's exact value, so that dot matches digit for digit.
test('手写笔压力 0.5 的点，和旧版写出的数字一字不差', () => {
  const legacy = cases.find(c => c.name === 'pen m tap')
  const geometry = getStrokeGeometry({ id: legacy.id, type: legacy.type, props: { ...legacy.props, segments: legacy.segments } })
  assert.equal(geometry.ink.paths[0], joined(legacy.paths[0]))
})
