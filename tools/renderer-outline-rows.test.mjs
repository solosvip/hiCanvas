import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { rowPixels } from './renderer-preview/outlines-probe.mjs'

test('一行像素的写法：偏移和颜色，一样的连着写；Linux 登记的只盖住写了的那几个 (#893)', () => {
  const pixels = rowPixels('19:49,130,237,255 20-22:49,131,238,191', rowPixels('0:1,2,3,4 20-21:48,130,237,239'))
  assert.deepEqual([...pixels.keys()].sort((a, b) => a - b), [0, 19, 20, 21, 22])
  assert.deepEqual([pixels.get(0), pixels.get(19), pixels.get(21)], [[1, 2, 3, 4], [49, 130, 237, 255], [49, 131, 238, 191]])
  assert.equal(rowPixels(undefined, pixels), pixels, '没登记的行照 Mac 的')
})

test('Linux 登记的每一行都是检查里真有的一行，颜色写得全 (#893)', async () => {
  const folder = new URL('./renderer-preview/', import.meta.url)
  const read = name => readFile(new URL(name, folder), 'utf8')
  const rows = JSON.parse(await read('outlines-on-linux.json'))
  const checks = (await Promise.all(['outlines-smoke.mjs', 'hints-smoke.mjs', 'crop-smoke.mjs'].map(read))).join('\n')
  for (const [name, words] of Object.entries(rows)) {
    const known = name.replace(/^(light|dark) /, '').replace(/^缩放 [\d.]+ /, '')
    assert.ok(checks.includes(known), `检查里没有「${name}」这一行了，从 outlines-on-linux.json 拿掉`)
    for (const colour of rowPixels(words).values()) {
      assert.ok(colour.length === 4 && colour.every(value => Number.isInteger(value) && value >= 0 && value <= 255), `${name}：${colour}`)
    }
  }
})
