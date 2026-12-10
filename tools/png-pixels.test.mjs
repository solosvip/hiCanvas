import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { deflateSync } from 'node:zlib'
import { bgra, pngPixels } from './png-pixels.mjs'

// A PNG of `pixels` (rows of channel values), each row written with its own filter, as an
// encoder may choose any of the five per row.
function png(width, height, color, rows, filters) {
  const channels = { 0: 1, 2: 3, 4: 2, 6: 4 }[color], stride = width * channels
  const at = (y, x) => (y < 0 || x < 0 ? 0 : rows[y][x])
  const paeth = (a, b, c) => {
    const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c)
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c
  }
  const lines = rows.map((row, y) => {
    const filter = filters[y % filters.length], line = Buffer.alloc(stride + 1)
    line[0] = filter
    for (let x = 0; x < stride; x++) {
      const left = at(y, x - channels), up = at(y - 1, x), corner = at(y - 1, x - channels)
      const guess = [0, left, up, (left + up) >> 1, paeth(left, up, corner)][filter]
      line[x + 1] = (row[x] - guess) & 255
    }
    return line
  })
  const chunk = (kind, body) => {
    const length = Buffer.alloc(4); length.writeUInt32BE(body.length)
    return Buffer.concat([length, Buffer.from(kind, 'latin1'), body, Buffer.alloc(4)])
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4); header[8] = 8; header[9] = color
  const data = deflateSync(Buffer.concat(lines)), half = data.length >> 1
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header),
    chunk('IDAT', data.subarray(0, half)), chunk('IDAT', data.subarray(half)), chunk('IEND', Buffer.alloc(0))])
}
const rgbaRows = [[255, 0, 0, 255, 0, 128, 0, 200, 10, 20, 30, 0], [1, 2, 3, 4, 250, 251, 252, 253, 99, 0, 255, 128],
  [7, 7, 7, 7, 200, 100, 50, 25, 0, 0, 0, 255], [9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 255, 254], [128, 128, 128, 128, 64, 32, 16, 8, 255, 255, 255, 255]]

test('五种行过滤都还原成原来的 RGBA 像素，分成几段的像素数据接起来读', () => {
  const { width, height, data } = pngPixels(png(3, 5, 6, rgbaRows, [0, 1, 2, 3, 4]))
  assert.deepEqual([width, height], [3, 5])
  assert.deepEqual([...data], rgbaRows.flat())
  // Paeth on every row, where the corner above-left decides most.
  assert.deepEqual([...pngPixels(png(3, 5, 6, rgbaRows, [4])).data], rgbaRows.flat())
})

test('没有透明的 RGB、灰度和带透明的灰度都补成 RGBA', () => {
  const rgb = [[10, 20, 30, 40, 50, 60], [70, 80, 90, 100, 110, 120]]
  assert.deepEqual([...pngPixels(png(2, 2, 2, rgb, [1, 3])).data], [10, 20, 30, 255, 40, 50, 60, 255, 70, 80, 90, 255, 100, 110, 120, 255])
  assert.deepEqual([...pngPixels(png(2, 1, 0, [[5, 250]], [2])).data], [5, 5, 5, 255, 250, 250, 250, 255])
  assert.deepEqual([...pngPixels(png(2, 1, 4, [[5, 6, 250, 7]], [4])).data], [5, 5, 5, 6, 250, 250, 250, 7])
})

test('像素按 Electron 截图的顺序换成蓝绿红透明', () => {
  assert.deepEqual([...bgra({ data: Buffer.from([1, 2, 3, 4, 5, 6, 7, 8]) })], [3, 2, 1, 4, 7, 6, 5, 8])
})

test('读不了的图明说：不是 PNG、位深不是 8、调色板图、过滤方式不认识', () => {
  assert.throws(() => pngPixels(Buffer.from('GIF89a')), /不是 PNG/)
  const deep = png(1, 1, 6, [[1, 2, 3, 4]], [0]); deep[24] = 16
  assert.throws(() => pngPixels(deep), /位深 16/)
  const palette = png(1, 1, 6, [[1, 2, 3, 4]], [0]); palette[25] = 3
  assert.throws(() => pngPixels(palette), /颜色类型 3/)
  assert.throws(() => pngPixels(png(1, 1, 6, [[1, 2, 3, 4]], [5])), /行过滤方式不认识：5/)
})
