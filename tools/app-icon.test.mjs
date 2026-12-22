import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'

// The app icon is fixed pictures (#728, #624): brand/app-icon.iconset was drawn once from the two
// SVGs in brand/ by the Electron drawing it shipped with (#603), as WebKit would draw the small ones
// otherwise. `npm run desktop:icon` makes the .icns from them. When a source changes they are drawn
// again, any Chromium drawing each SVG at each picture's size, and shown to the person first.
const iconset = new URL('../brand/app-icon.iconset/', import.meta.url)
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')
// The sources the pictures were drawn from: up to 32 pixels the small drawing (bolder, no dot
// grid), from 64 the large one.
const sources = {
  'brand/app-icon.svg': '88b171b921f9b7aaa24157a64c5ea9145ff6a9e3923868e16296c694645bc599',
  'brand/app-icon-small.svg': '6ca90306a9fc066c740128fae2a162405c0eef5f5528bb6525af197799aa64b0',
}
// Every picture a macOS .iconset takes: its file, its size in pixels, its SHA-256.
const pictures = [
  ['icon_16x16.png', 16, '2beb835d2d798a863609681831dbdbc486fbac6535c0f4a30edbc0ac2b8f1895'],
  ['icon_16x16@2x.png', 32, '148ebf99e81c9cfb08dfeafffd37e3c7a608ff5a829dd00ef444364e765d4e51'],
  ['icon_32x32.png', 32, '148ebf99e81c9cfb08dfeafffd37e3c7a608ff5a829dd00ef444364e765d4e51'],
  ['icon_32x32@2x.png', 64, 'dcb44f7f7a1fec956bef75f106376ddcbb70286447975728e79906bdaf5bfcba'],
  ['icon_128x128.png', 128, 'a52d1564d5c6db6e5694d512e8687ba7c69dcef8a2156435ccf96bc5c811bf58'],
  ['icon_128x128@2x.png', 256, 'a04aca8d27a2f72a526665c7c17a834b62e8ee8f6d2029ac1d5a585b6078f081'],
  ['icon_256x256.png', 256, 'a04aca8d27a2f72a526665c7c17a834b62e8ee8f6d2029ac1d5a585b6078f081'],
  ['icon_256x256@2x.png', 512, 'da9dcd31cc6ccb66cabb767e161b45b7506743b2ba22c883d471133bc5b19b89'],
  ['icon_512x512.png', 512, 'da9dcd31cc6ccb66cabb767e161b45b7506743b2ba22c883d471133bc5b19b89'],
  ['icon_512x512@2x.png', 1024, 'a18e7dcaf41453b5d1b427e6c223f534a2411f797eafca33e2d0f25b43e61c9d'],
]

test('应用图标十张图齐全，尺寸对、有透明通道，内容没变', async () => {
  const files = (await readdir(iconset)).filter(name => !name.startsWith('.'))
  assert.deepEqual(files.sort(), pictures.map(([file]) => file).sort())
  for (const [file, size, hash] of pictures) {
    const bytes = await readFile(new URL(file, iconset))
    assert.equal(bytes.toString('latin1', 12, 16), 'IHDR', `${file} 不是 PNG`)
    // Colour types 4 and 6 carry an alpha channel.
    assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20), [4, 6].includes(bytes[25])], [size, size, true], file)
    assert.equal(sha256(bytes), hash, `${file} 变了`)
  }
})

test('源图和固定图片对得上：源图改了就要重画这十张，并先给用户看', async () => {
  for (const [path, hash] of Object.entries(sources)) {
    assert.equal(sha256(await readFile(new URL(`../${path}`, import.meta.url))), hash, `${path} 改了，brand/app-icon.iconset 还是按旧图画的`)
  }
})

test('两张源图都是 1024 见方的画布，网页标签页用的小图标由页面头部引用', async () => {
  for (const path of Object.keys(sources)) {
    const text = await readFile(new URL(`../${path}`, import.meta.url), 'utf8')
    assert.match(text, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 1024 1024">/, path)
  }
  const page = await readFile(new URL('../index.html', import.meta.url), 'utf8')
  assert.match(page, /<link rel="icon" type="image\/svg\+xml" href="\/brand\/favicon\.svg" \/>/)
  assert.match(await readFile(new URL('../brand/favicon.svg', import.meta.url), 'utf8'), /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox=/)
})
