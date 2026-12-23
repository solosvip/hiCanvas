import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { comparable, onLinux, ownLetters, rounding } from './renderer-preview/on-linux.js'

const app = ['AV ffi 0123456789 !?.,', 'Cafe\u0301 Ångström naïve Æ Œ ß', '中文汉字，画板测试。「引号」', 'A\tB\n—“”…']
const systems = ['😀', '👍🏽', '👨‍👩‍👧‍👦', '❤️', 'かな', 'ｱ', '한글', 'שלום', 'مرحبا', '𠮷']

test('Linux 上的检查只去掉由系统画的字，应用自带的字一个不少；Mac 上一个不去 (#893)', t => {
  t.after(() => { delete globalThis.__HICANVAS_LINUX__ })
  assert.equal(onLinux(), false, '没人说在 Linux 上，就照 Mac 的查')
  for (const text of [...app, ...systems]) assert.equal(ownLetters(text), text)
  assert.equal(rounding('Board'), 0)
  globalThis.__HICANVAS_LINUX__ = true
  for (const text of app) assert.ok(comparable(text), text)
  for (const text of systems) assert.ok(!comparable(text) && ownLetters(text) === '', `${text} → ${ownLetters(text)}`)
  assert.equal(ownLetters('AV ffi 中文 日本語 한글'), 'AV ffi 中文 日本語 ')
  assert.equal(rounding('Board'), 5 / 64)
})
