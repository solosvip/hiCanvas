import './test-sandbox.mjs'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { MAX_WIDTH, isTooWide, lineWidth, widthProblems } from './file-lines.mjs'

test('行宽按字数算：一个汉字算一个，行尾的回车不算；拆不开的网址、data: 数据、长编码串放过', () => {
  assert.equal(MAX_WIDTH, 160)
  assert.equal(lineWidth('中文 ab\r'), 5)
  assert.equal(isTooWide(`${'x = 1; '.repeat(22)}x = 1;`), false, '正好 160 个字不算超')
  assert.equal(isTooWide(`${'x = 1; '.repeat(22)}x = 12;`), true)
  assert.equal(isTooWide(`// ${'中'.repeat(157)}`), false)
  assert.equal(isTooWide(`// ${'中'.repeat(158)}`), true)
  assert.equal(isTooWide(`fetch('https://example.com/${'a/'.repeat(80)}')`), false)
  assert.equal(isTooWide(`img.src = 'data:image/png;base64,${'Aa'.repeat(80)}'`), false)
  assert.equal(isTooWide(`const hash = '${'0f'.repeat(64)}' // sha-256 of the empty file and some words to make it long`), false)
})

test('只报源码文件里超宽的行', () => {
  const wide = 'x = 1; '.repeat(30)
  assert.deepEqual(widthProblems([
    { path: 'src/a.jsx', line: 7, text: wide },
    { path: 'src/a.jsx', line: 8, text: 'short' },
    { path: 'docs/a.md', line: 1, text: wide },
    { path: 'package.json', line: 1, text: wide },
  ]), [`src/a.jsx 第 7 行：${[...wide].length} 个字符，超过行宽 160。`])
})
