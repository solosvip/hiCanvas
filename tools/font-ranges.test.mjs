import './test-sandbox.mjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { shortcutKeys } from '../ui/kit/kbd.js'

// What the interface writes from the Chinese blocks must be in hiCanvas CJK (src/styles/fonts.css):
// outside it WebKit takes the system's fallback, which draws some of them far smaller than the old
// shell did (#762). Read from the style and the word tables, so no PingFang is needed (Linux).
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const declared = [...read('src/styles/fonts.css').matchAll(/@font-face\s*{([^}]*)}/g)].map(([, body]) => {
  const value = name => body.match(new RegExp(`${name}:\\s*([^;]+)`))[1].trim()
  return { source: value('src'), weight: value('font-weight'), ranges: value('unicode-range') }
})
const chineseFaces = declared.filter(face => face.source.includes('PingFang'))
const faces = chineseFaces.map(face => face.ranges.split(',').map(range => range.trim().slice(2).split('-').map(end => parseInt(end, 16))))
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

// What WebKit takes the list's line height from is the family's face declared last (#778): a face that
// draws nothing, from the system font, one for each weight of the Chinese ones. Only the shell shows
// the height itself (tools/renderer-preview/shell-lines.mjs).
test('中文字体这一家最后声明的是只管行高的系统字体，每个字重一段', () => {
  const lines = declared.slice(chineseFaces.length)
  assert.deepEqual(declared.slice(0, chineseFaces.length), chineseFaces)
  assert.deepEqual(lines.map(face => face.weight), chineseFaces.map(face => face.weight))
  for (const face of lines) assert.deepEqual([face.source, face.ranges], ['local("System Font")', 'U+10FFFD'])
})

test('界面文字表里的汉字、中文标点和小号字符都在中文字体的范围里', () => {
  for (const path of tables) assert.deepEqual(outside(read(path).replace(comments, ' ')), [], path)
})
