import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { languageReleased, openingLanguage, showLanguage, startingLanguage } from '../src/new-editor/language.js'
import { keepPreferences } from '../src/new-editor/preferences.js'
import { openingOptions } from '../src/new-editor/opening.js'
import { creationFixture } from './creation-test-fixture.mjs'

// #537: the 界面语言 the new editor starts in, keeps and shows (spec #536).
const key = 'hicanvas:preferences'
function memory(initial) {
  const items = new Map(initial === undefined ? [] : [[key, JSON.stringify(initial)]])
  return {
    getItem: name => items.get(name) ?? null, setItem: (name, value) => { items.set(name, String(value)) },
    saved: () => JSON.parse(items.get(key) ?? 'null'),
  }
}
const record = locale => ({ version: 13, user: { id: 'old-id', color: '#E34BA9', locale, isSnapMode: true } })

test('放出以后：记录里是简体中文或英文就照用，否则看电脑的第一个语言，任何一种中文是简体中文，别的是英文', () => {
  const start = (kept, system) => startingLanguage({ kept, system, released: true })
  assert.equal(start('en', ['zh-CN']), 'en')
  assert.equal(start('zh-cn', ['en-US']), 'zh-cn', '旧版给每条记录写的中文照旧')
  assert.equal(start('ja', ['ja-JP']), 'en', '旧版选过的别的语言不认，跟电脑')
  assert.equal(start(undefined, ['zh-TW', 'en']), 'zh-cn')
  assert.equal(start(undefined, ['zh-Hant-HK']), 'zh-cn')
  assert.equal(start(undefined, ['fr-FR', 'zh-CN']), 'en', '只看第一个')
  assert.equal(start(undefined, []), 'en', '说不出电脑的语言时照规格「其他情况用英文」')
  assert.equal(startingLanguage({ kept: 'zh-cn', system: ['zh-CN'], released: true, preview: 'en' }), 'en', '开发版预览优先')
})

test('总开关打开了（#548）：电脑是英文的新用户看到英文，老用户记录里是中文的仍是中文', () => {
  assert.equal(languageReleased, true)
  assert.equal(startingLanguage({ kept: undefined, system: ['en-US'] }), 'en', '新用户，电脑是英文')
  assert.equal(startingLanguage({ kept: undefined, system: ['zh-Hans-CN'] }), 'zh-cn', '新用户，电脑是中文')
  assert.equal(startingLanguage({ kept: 'zh-cn', system: ['en-US'] }), 'zh-cn', '老用户：旧版写进记录的中文')
  assert.equal(startingLanguage({ kept: 'en', system: ['zh-CN'] }), 'en', '选过英文的照旧')
  // A window as the app opens one: what its page keeps and its computer's languages.
  const window = (kept, languages) => ({ localStorage: memory(kept === undefined ? undefined : record(kept)), navigator: { languages } })
  assert.equal(openingLanguage(window(undefined, ['en-US', 'zh-CN'])), 'en')
  assert.equal(openingLanguage(window('zh-cn', ['en-US'])), 'zh-cn')
  assert.equal(openingLanguage(window('en', ['en-US']), 'zh-cn'), 'zh-cn', '开发版预览优先')
})

test('关着时（放出以前）：不管记录和电脑，一律简体中文；只有开发版预览能换', () => {
  const start = (kept, system, preview) => startingLanguage({ kept, system, preview, released: false })
  assert.equal(start('en', ['en-US']), 'zh-cn')
  assert.equal(start(undefined, ['fr']), 'zh-cn')
  assert.equal(start('zh-cn', ['zh-CN'], 'en'), 'en')
})

test('记住：放出以后改了语言写回记录的 locale，别的字段不动；放出以前不写', async () => {
  const storage = memory(record('ja')), f = await creationFixture()
  const stop = keepPreferences({ interaction: f.interaction, storage, language: { keep: true, start: kept => kept === 'ja' ? 'en' : 'zh-cn' } })
  try {
    assert.equal(f.interaction.getPreferences().language, 'en', '开头的语言由宿主按记录定')
    assert.deepEqual(storage.saved(), record('ja'), '只是读，没有改写')
    f.interaction.setPreferences({ language: 'zh-cn' })
    assert.deepEqual(storage.saved(), record('zh-cn'))
  } finally { stop(); f.close() }
  const before = memory(record('zh-cn')), g = await creationFixture()
  const stopBefore = keepPreferences({ interaction: g.interaction, storage: before, language: { start: () => 'en' } })
  try {
    assert.equal(g.interaction.getPreferences().language, 'en')
    g.interaction.setPreferences({ language: 'zh-cn' })
    g.interaction.setPreferences({ language: 'en' })
    assert.deepEqual(before.saved(), record('zh-cn'), '预览的英文不记住')
  } finally { stopBefore(); g.close() }
})

test('页面根元素的语言标记跟着界面语言，停下时放回原来的', async () => {
  const document = { documentElement: { lang: 'zh-CN' } }, f = await creationFixture()
  const stop = showLanguage(f.interaction, document)
  try {
    assert.equal(document.documentElement.lang, 'zh-CN')
    f.interaction.setPreferences({ language: 'en' })
    assert.equal(document.documentElement.lang, 'en')
  } finally { stop(); f.close() }
  assert.equal(document.documentElement.lang, 'zh-CN')
})

test('开发版地址：?lang=en 预览英文、?ui=minimal 换极简界面，只认这几个值', () => {
  assert.deepEqual(openingOptions({ search: '?conversation=a&lang=en' }), { minimalUi: false, studioUi: false, previewLanguage: 'en' })
  assert.deepEqual(openingOptions({ search: '?lang=zh-cn&ui=minimal' }), { minimalUi: true, studioUi: false, previewLanguage: 'zh-cn' })
  assert.deepEqual(openingOptions({ search: '?lang=fr&ui=plain' }), { minimalUi: false, studioUi: false, previewLanguage: null })
  assert.deepEqual(openingOptions(), { minimalUi: false, studioUi: false, previewLanguage: null })
})
