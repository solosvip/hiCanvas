import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { coloursOf, moves } from '../renderer/picture-file.js'

const bytes = part => typeof part === 'string' ? Buffer.from(part, 'latin1') : Buffer.from(part)
const read = (...parts) => new TextDecoder('latin1').decode(Buffer.concat(parts.map(bytes)))
const png = '\x89PNG\r\n\x1a\n\0\0\0\rIHDR', jpeg = [0xff, 0xd8, 0xff, 0xe0], webp = 'RIFF\x10\0\0\0WEBPVP8X'

test('小图照原图自己的颜色缩：没写色彩说明的是普通颜色，写了的和认不出的不丢颜色（#809）', () => {
  for (const plain of [read(png, 'sRGB', 'IDAT'), read(jpeg, 'JFIF'), read(webp, 'VP8 ')]) assert.equal(coloursOf(plain), 'srgb')
  for (const told of [read(png, 'iCCP', 'Display P3'), read(png, 'cICP'), read(jpeg, 'Exif', 'x'.repeat(70000), 'ICC_PROFILE'), read(webp, 'ICCP')]) {
    assert.equal(coloursOf(told), 'display-p3')
  }
  for (const other of [read('\0\0\0\x18ftypheic'), read('\0\0\0\x18ftypavif'), read('BM'), '']) assert.equal(coloursOf(other), 'display-p3')
})

test('会动的图认得出来，不做小图（#809）', () => {
  for (const moving of [read('GIF89a'), read(png, 'acTL'), read(webp, 'ANIM'), read('\0\0\0\x18ftypavis')]) assert.equal(moves(moving), true)
  for (const still of [read(png, 'IDAT'), read(jpeg), read(webp, 'VP8 '), read('\0\0\0\x18ftypavif')]) assert.equal(moves(still), false)
})
