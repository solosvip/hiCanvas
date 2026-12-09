import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { iconSources, iconsetPlan, pictureProblem, pngFacts } from './app-icon.mjs'

// A PNG header as the drawing step writes it: signature, IHDR length and name, size, depth 8, colour type.
function png(width, height, colourType = 6) {
  const bytes = Buffer.alloc(33)
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes)
  bytes.writeUInt32BE(13, 8)
  bytes.write('IHDR', 12, 'latin1')
  bytes.writeUInt32BE(width, 16)
  bytes.writeUInt32BE(height, 20)
  bytes[24] = 8
  bytes[25] = colourType
  return bytes
}

test('图标集十张图齐全：每个尺寸一倍和两倍，32 和 16 像素用小图，64 起用大图', () => {
  const plan = iconsetPlan()
  assert.deepEqual(plan.map(entry => `${entry.file}=${entry.size}:${entry.source}`), [
    'icon_16x16.png=16:small', 'icon_16x16@2x.png=32:small', 'icon_32x32.png=32:small', 'icon_32x32@2x.png=64:large',
    'icon_128x128.png=128:large', 'icon_128x128@2x.png=256:large', 'icon_256x256.png=256:large', 'icon_256x256@2x.png=512:large',
    'icon_512x512.png=512:large', 'icon_512x512@2x.png=1024:large',
  ])
})

test('画出来的图尺寸不对、没有透明通道或不是 PNG，就不放进图标集', () => {
  const entry = { file: 'icon_32x32.png', size: 32 }
  assert.equal(pictureProblem(entry, png(32, 32)), null)
  assert.equal(pictureProblem(entry, png(32, 32, 4)), null)
  assert.match(pictureProblem(entry, png(64, 64)), /64×64，应为 32×32/)
  assert.match(pictureProblem(entry, png(32, 32, 2)), /没有透明通道/)
  assert.match(pictureProblem(entry, Buffer.from('not a picture')), /不是 PNG/)
  assert.deepEqual(pngFacts(png(1024, 1024)), { width: 1024, height: 1024, alpha: true })
})

test('两张源图都是 1024 见方的画布，网页标签页用的小图标由页面头部引用', async () => {
  for (const path of Object.values(iconSources)) {
    const text = await readFile(new URL(`../${path}`, import.meta.url), 'utf8')
    assert.match(text, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 1024 1024">/, path)
  }
  const page = await readFile(new URL('../index.html', import.meta.url), 'utf8')
  assert.match(page, /<link rel="icon" type="image\/svg\+xml" href="\/brand\/favicon\.svg" \/>/)
  assert.match(await readFile(new URL('../brand/favicon.svg', import.meta.url), 'utf8'), /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox=/)
})
