import './test-sandbox.mjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { shortcutKeys } from '../ui/kit/kbd.js'

// What the interface writes from the Chinese blocks must be in hiCanvas CJK (src/styles/fonts.css):
// outside it WebKit takes the system's fallback, which draws some of them far smaller than the old
// shell did (#762). Read from the style and the word tables, so no PingFang is needed (Linux).
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const faces = [...read('src/styles/fonts.css').matchAll(/@font-face\s*{[^}]*unicode-range:([^;}]+)/g)]
  .map(([, list]) => list.split(',').map(range => range.trim().slice(2).split('-').map(end => parseInt(end, 16))))
const tables = ['ui/text.js', 'ui/kit/kbd.js', 'engine/text.js', 'renderer/wording.js', 'content-channel/text.js', 'src/text.js']
const chinese = code => (code >= 0x2E80 && code <= 0x9FFF) || (code >= 0xF900 && code <= 0xFAFF)
  || (code >= 0xFE10 && code <= 0xFE6F) || (code >= 0xFF00 && code <= 0xFFEF)
const comments = /\/\*[\s\S]*?\*\/|(?<![:'"`\\])\/\/.*$/gm
const outside = text => [...new Set(text)].filter(mark => chinese(mark.codePointAt(0))
  && !faces.every(face => face.some(([from, to = from]) => mark.codePointAt(0) >= from && mark.codePointAt(0) <= to)))

test('快捷键里的 > 和 < 画成小号字符，中文字体的范围盖得到它们', () => {
  assert.equal(faces.length, 3)
  const marks = shortcutKeys({ shift: true, keys: ['>', '<'] })
  assert.deepEqual(marks, ['⇧', '﹥', '﹤'])
  assert.deepEqual(outside(marks.join('')), [])
})

test('界面文字表里的汉字、中文标点和小号字符都在中文字体的范围里', () => {
  for (const path of tables) assert.deepEqual(outside(read(path).replace(comments, ' ')), [], path)
})
