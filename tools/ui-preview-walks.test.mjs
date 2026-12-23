import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { differences, turnedAway, withoutFace } from './ui-preview/walks.mjs'
import { readingParts } from './ui-preview/readings-parts.mjs'

// #708: the interface's Chinese face leads every font list now; the old readings, taken in the old
// app, have none. It is left out before a part's readings are compared, and nothing else is.
test('the Chinese face is left out of the font lists read, and nothing else', () => {
  const old = { title: { 'font-family': 'Inter, ui-sans-serif, "Segoe UI", sans-serif', 'font-size': '12px' }, rows: [['菜单', 'Inter, sans-serif']] }
  const read = {
    title: { 'font-family': '"hiCanvas CJK", Inter, ui-sans-serif, "Segoe UI", sans-serif', 'font-size': '12px' },
    rows: [['菜单', 'hiCanvas CJK, Inter, sans-serif']],
  }
  assert.deepEqual(differences(read, old).map(d => d.path), ['/title/font-family', '/rows/0/1'])
  assert.deepEqual(differences(withoutFace(read), old), [])
  const larger = structuredClone(read)
  larger.title['font-size'] = '13px'
  assert.deepEqual(differences(withoutFace(larger), old), [{ path: '/title/font-size', actual: '13px', expected: '12px' }])
  assert.deepEqual(withoutFace({ n: 3, none: null, on: true, words: 'hiCanvas' }), { n: 3, none: null, on: true, words: 'hiCanvas' })
})

// #781: a YouTube embed now asks hiCanvas's own page for its player, which the walks turn away in its place.
test('the page that frames an expected player is expected with it, and nothing else of its kind', () => {
  const dialog = readingParts['embed-dialog'], port = 'http://embed.localhost:50123'
  assert.equal(turnedAway(dialog, `${port}/youtube/dQw4w9WgXcQ`), true)
  assert.equal(turnedAway(dialog, 'https://www.youtube.com/embed/dQw4w9WgXcQ'), true)
  for (const url of [`${port}/youtube/aqz-KE-bpKQ`, `${port}/youtube/dQw4w9WgXcQ?autoplay=1`, `${port}/index.html`,
    'http://abc.localhost:50123/youtube/dQw4w9WgXcQ', 'https://embed.localhost:50123/youtube/dQw4w9WgXcQ',
    'http://embed.localhost.example.invalid/youtube/dQw4w9WgXcQ']) {
    assert.equal(turnedAway(dialog, url), false, url)
  }
  assert.equal(turnedAway({ refuses: [/^https:\/\/www\.youtube\.com\//] }, `${port}/youtube/aqz-KE-bpKQ`), true)
  assert.equal(turnedAway({}, `${port}/youtube/dQw4w9WgXcQ`), false)
})
