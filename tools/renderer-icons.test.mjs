import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import * as drawn from '../renderer/icons.js'

// The straight pieces of a path as [x1, y1, x2, y2]; curves and arcs only move the pen.
const counts = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 }
function walk(d) {
  const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)/g), lines = [], ends = []
  let x = 0, y = 0, startX = 0, startY = 0, command = '', at = 0
  while (at < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[at])) command = tokens[at++]
    const lower = command.toLowerCase(), relative = command === lower
    const args = tokens.slice(at, at + counts[lower]).map(Number)
    at += counts[lower]
    let nx = x, ny = y
    if (lower === 'z') [nx, ny] = [startX, startY]
    else if (lower === 'h') nx = relative ? x + args[0] : args[0]
    else if (lower === 'v') ny = relative ? y + args[0] : args[0]
    else [nx, ny] = [args.at(-2) + (relative ? x : 0), args.at(-1) + (relative ? y : 0)]
    if (['l', 'h', 'v', 'z'].includes(lower)) lines.push([x, y, nx, ny])
    if (lower === 'm') { [startX, startY] = [nx, ny]; command = relative ? 'l' : 'L' }
    ends.push([nx, ny])
    x = nx
    y = ny
  }
  return { lines, ends }
}
const near = value => Math.abs(value - Math.round(value)) < 1e-6
const icons = Object.entries(drawn).filter(([, value]) => Array.isArray(value))

test('补画的图标照 Lucide 的规范：横竖的线落在整像素上，线条离边至少 1', () => {
  assert.ok(icons.length > 20)
  for (const [name, icon] of icons) for (const [tag, values] of icon) {
    const stroked = values.stroke !== 'none', room = stroked ? 2 : 1, inside = value => value >= room - 1e-6 && value <= 24 - room + 1e-6
    if (tag === 'path') {
      const { lines, ends } = walk(values.d)
      for (const [x1, y1, x2, y2] of lines) {
        if (stroked && x1 === x2 && y1 !== y2) assert.ok(near(x1), `${name}：竖线 x=${x1} 不在整像素上`)
        if (stroked && y1 === y2 && Math.abs(x2 - x1) > .05) assert.ok(near(y1), `${name}：横线 y=${y1} 不在整像素上`)
      }
      for (const [x, y] of ends) assert.ok(inside(x) && inside(y), `${name}：${x},${y} 离边不到 1`)
    } else if (tag === 'rect') {
      const [x, y, width, height] = ['x', 'y', 'width', 'height'].map(key => Number(values[key]))
      for (const value of [x, y, width, height]) assert.ok(near(value), `${name}：方框 ${values.x},${values.y} 不在整像素上`)
      assert.ok(inside(x) && inside(y) && inside(x + width) && inside(y + height), `${name}：方框离边不到 1`)
    } else if (tag === 'circle') {
      const [cx, cy, r] = ['cx', 'cy', 'r'].map(key => Number(values[key]))
      assert.ok(inside(cx - r) && inside(cx + r) && inside(cy - r) && inside(cy + r), `${name}：圆离边不到 1`)
    } else assert.fail(`${name}：${tag} 不在检查范围内，先补上它的检查`)
  }
})

test('检查读得懂路径：横竖线、相对坐标、接续的命令和闭合', () => {
  assert.deepEqual(walk('M5 12h14M19 7v10').lines, [[5, 12, 19, 12], [19, 7, 19, 17]])
  assert.deepEqual(walk('m15 8 4 4-4 4z').lines, [[15, 8, 19, 12], [19, 12, 15, 16], [15, 16, 15, 8]])
  assert.deepEqual(walk('M4 16c-1.1 0-2-.9-2-2V4').lines, [[2, 14, 2, 4]])
})
