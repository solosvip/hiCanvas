import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { deflateSync, inflateSync } from 'node:zlib'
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

// The reading as it was written first, a byte at a time, kept here as what the faster one must give (#918).
function byteByByte(picture, width, height, channels) {
  const parts = []
  for (let at = 8; at < picture.length;) {
    const length = picture.readUInt32BE(at)
    if (picture.toString('latin1', at + 4, at + 8) === 'IDAT') parts.push(picture.subarray(at + 8, at + 8 + length))
    at += 12 + length
  }
  const raw = inflateSync(Buffer.concat(parts)), stride = width * channels, rows = Buffer.alloc(stride * height)
  const paeth = (left, up, corner) => {
    const p = left + up - corner, a = Math.abs(p - left), b = Math.abs(p - up), c = Math.abs(p - corner)
    return a <= b && a <= c ? left : b <= c ? up : corner
  }
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)], start = y * stride
    for (let x = 0; x < stride; x++) {
      const left = x >= channels ? rows[start + x - channels] : 0, up = start ? rows[start + x - stride] : 0
      const corner = start && x >= channels ? rows[start + x - stride - channels] : 0
      const guess = filter === 0 ? 0 : filter === 1 ? left : filter === 2 ? up : filter === 3 ? (left + up) >> 1 : paeth(left, up, corner)
      rows[start + x] = (raw[y * (stride + 1) + 1 + x] + guess) & 255
    }
  }
  const data = Buffer.alloc(width * height * 4)
  for (let i = 0, o = 0; i < rows.length; i += channels, o += 4) {
    const grey = channels < 3
    data[o] = rows[i]; data[o + 1] = rows[grey ? i : i + 1]; data[o + 2] = rows[grey ? i : i + 2]
    data[o + 3] = channels === 4 ? rows[i + 3] : channels === 2 ? rows[i + 1] : 255
  }
  return data
}

// The same numbers on every run.
function noise(seed) {
  let value = seed
  return () => (value = (value * 1103515245 + 12345) % 2147483648) >> 16 & 255
}

test('和一个字节一个字节读出来的像素完全一样：五种过滤各种先后、奇数宽、有没有透明、灰度', () => {
  const next = noise(1), orders = [[0], [1], [2], [3], [4], [0, 1, 2, 3, 4], [4, 3, 2, 1, 0], [3, 3, 4, 1, 4, 2]]
  for (const [color, channels] of [[6, 4], [2, 3], [0, 1], [4, 2]]) {
    for (const [width, height] of [[1, 1], [1, 7], [7, 1], [3, 5], [13, 11], [64, 17]]) {
      // Also whole runs of a byte and its opposite: where Paeth's three are equally near.
      const rows = Array.from({ length: height }, (_, y) => Array.from({ length: width * channels }, () => (y % 3 === 2 ? (next() & 1) * 255 : next())))
      for (const filters of orders) {
        const picture = png(width, height, color, rows, filters)
        assert.ok(pngPixels(picture).data.equals(byteByByte(picture, width, height, channels)), `${color} ${width}×${height} ${filters}`)
      }
    }
  }
})

test('一张 1280×800 的图，两种读法读出来一样（各用多少毫秒记在报告里）', () => {
  const next = noise(2), width = 1280, height = 800
  const rows = Array.from({ length: height }, (_, y) => Array.from({ length: width * 4 }, (_, x) => (x % 4 === 3 ? 255 : (x + y) % 97 < 60 ? 240 : next())))
  const picture = png(width, height, 6, rows, [0, 1, 2, 3, 4])
  const timed = read => {
    const times = [], results = []
    for (let i = 0; i < 5; i++) { const from = performance.now(); results.push(read()); times.push(performance.now() - from) }
    return [results[0], times.sort((a, b) => a - b)[2]]
  }
  const [now, fast] = timed(() => pngPixels(picture).data), [before, slow] = timed(() => byteByByte(picture, width, height, 4))
  assert.ok(now.equals(before))
  // Printed, not a diagnostic: the runner's report keeps no diagnostics.
  console.log(`PNG 1280×800：一个字节一个字节 ${slow.toFixed(1)} 毫秒，现在 ${fast.toFixed(1)} 毫秒（五次的中间值）`)
})

