import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { englishOf, inEnglish } from './ui-preview/english-words.mjs'
import { pending } from './ui-preview/english-pending.mjs'
import { uiTextEn } from '../ui/text-en.js'

test('英文排版检查走步骤时，按中文找的地方换成英文：长的先换，带编号的句子也换（#539）', () => {
  const form = uiTextEn.generationPanel.film.name
  assert.equal(inEnglish(`document.querySelector('form[aria-label="AI 影片生成"]')`), `document.querySelector('form[aria-label="${form}"]')`)
  assert.equal(inEnglish(`point('移除参考图 3')`), `point('${uiTextEn.generationPanel.remove(3)}')`)
  assert.equal(inEnglish('no words here: 42'), 'no words here: 42')
})

test('换进去的英文在哪种引号里都还是原来的字', () => {
  const entries = [...englishOf.entries()], sample = entries.filter(([, en], i) => i % 15 === 0 || /['"`\\$]/.test(en))
  assert.ok(sample.length > 20)
  for (const [zh, en] of sample) {
    for (const mark of ["'", '"', '`']) assert.equal(new Function(`return ${inEnglish(`${mark}${zh}${mark}`)}`)(), en, `${zh} 在 ${mark} 里`)
  }
})

test('两张表配出的中英对照够多、都是中文对英文；暂缓的地方写成一句能用的选择器，暂缓的句子都是中文', () => {
  assert.ok(englishOf.size > 300, `配出的对照太少（${englishOf.size}）`)
  for (const [zh, en] of englishOf) { assert.match(zh, /[㐀-鿿]/); assert.notEqual(zh, en) }
  assert.match(pending.areas, /^[^,]+(, [^,]+)*$/)
  for (const sentence of pending.sentences) assert.match(sentence, /[㐀-鿿]/)
})

test('只换整句：别的句子里碰巧有的词不换，名字后面跟着快捷键的照样换', () => {
  assert.equal(inEnglish(`b.textContent.trim() === '放入画板'`), `b.textContent.trim() === '放入画板'`)
  assert.equal(inEnglish(`/链接/.test(text)`), `/链接/.test(text)`)
  assert.equal(inEnglish(`[aria-label="复制副本 — ⌘ D"]`), `[aria-label="${uiTextEn.quickActions.duplicate} — ⌘ D"]`)
  const chosen = JSON.stringify('[aria-label="选择参考图"]')
  assert.equal(JSON.parse(inEnglish(chosen)), `[aria-label="${uiTextEn.generationPanel.choose}"]`, '写在转义的引号里的也换')
})
