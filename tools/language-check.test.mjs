import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as zhUi from '../ui/text.js'
import * as enUi from '../ui/text-en.js'
import * as zhStudio from '../ui/studio/text.js'
import * as enStudio from '../ui/studio/text-en.js'
import * as zhApp from '../src/text.js'
import * as enApp from '../src/text-en.js'
import * as zhEngine from '../engine/text.js'
import * as enEngine from '../engine/text-en.js'
import * as zhRenderer from '../renderer/wording.js'
import * as enRenderer from '../renderer/wording-en.js'
import * as zhContent from '../content-channel/text.js'
import * as enContent from '../content-channel/text-en.js'
import * as zhDesktop from '../desktop/text.mjs'
import * as enDesktop from '../desktop/text-en.mjs'
import * as zhServer from '../server/text.mjs'
import * as enServer from '../server/text-en.mjs'
import { checkVisibleChinese, chineseText, compareTextTables, covers, hasChinese, languageScope, pendingLanguage, textTables } from './check-language.mjs'
import { pending } from './ui-preview/english-pending.mjs'
import { languageReleased } from '../src/new-editor/language.js'
import { shellLanguageReleased } from '../desktop/language.mjs'

// #537: the two checks that keep the app's words in tables with their English (spec #536).
const root = fileURLToPath(new URL('../', import.meta.url))
// Each table's module, imported by name (the restricted-import check wants literal targets); a
// table added to the list is added here too.
const modules = {
  'ui/text.js': zhUi, 'ui/text-en.js': enUi, 'ui/studio/text.js': zhStudio, 'ui/studio/text-en.js': enStudio,
  'src/text.js': zhApp, 'src/text-en.js': enApp, 'engine/text.js': zhEngine, 'engine/text-en.js': enEngine,
  'renderer/wording.js': zhRenderer, 'renderer/wording-en.js': enRenderer,
  'content-channel/text.js': zhContent, 'content-channel/text-en.js': enContent,
  'desktop/text.mjs': zhDesktop, 'desktop/text-en.mjs': enDesktop,
  'server/text.mjs': zhServer, 'server/text-en.mjs': enServer,
}
const load = ([file, name]) => {
  assert.ok(modules[file], `${file} 要在这个测试开头导入`)
  return modules[file][name]
}

test('每张文字表的英文和中文一一对应：名字相同、要填的值一样多；还没写完的表只许整块缺', () => {
  for (const table of textTables) {
    const errors = compareTextTables(load(table.original), load(table.english), { complete: table.complete, where: `${table.name}：` })
    assert.deepEqual(errors, [], table.name)
  }
})

test('文字表对照：缺一句、多一句、要填的值对不上、英文是空的，都说出来', () => {
  const zh = { a: { name: '工具', count: n => `${n} 项`, list: { x: '甲' } }, b: { y: '乙' } }
  assert.deepEqual(compareTextTables(zh, { a: { name: 'Tools', count: n => `${n} items`, list: { x: 'A' } }, b: { y: 'B' } }), [])
  assert.deepEqual(compareTextTables(zh, { a: { name: 'Tools', count: n => `${n} items`, list: { x: 'A' } } }), ['b：缺英文。'])
  assert.deepEqual(compareTextTables(zh, { a: { name: 'Tools', count: n => `${n} items`, list: { x: 'A' } } }, { complete: false }), [], '没写完的表整块缺可以')
  assert.deepEqual(compareTextTables(zh, { a: { name: 'Tools', count: n => `${n} items`, list: {} }, b: { y: 'B' } }, { complete: false }),
    ['a.list.x：缺英文。'], '写了的那块不许缺一句')
  assert.deepEqual(compareTextTables(zh, { a: { name: 'Tools', count: () => 'items', list: { x: 'A', z: 'Z' } }, b: { y: ' ' } }), [
    'a.count：中文填 1 个值，英文填 0 个。', 'a.list.z：中文里没有这一项。', 'b.y：英文是空的。',
  ])
  const label = { a: { name: ({ label, total }) => `${label} ${total}` } }
  assert.deepEqual(compareTextTables(label, { a: { name: ({ label, total }) => `${label} of ${total}` } }), [])
  assert.deepEqual(compareTextTables(label, { a: { name: ({ name, total }) => `${name} of ${total}` } }),
    ['a.name：中文填的是 {label,total}，英文填的是 {name,total}。'], '要填的值名字也要一样')
  assert.deepEqual(compareTextTables(zh, { a: { name: () => 'Tools', count: 'items', list: 'A' }, b: { y: 'B' } }), [
    'a.name：中文和英文一个是要填值的句子、一个不是。', 'a.count：中文和英文一个是要填值的句子、一个不是。', 'a.list：中文是一组字，英文不是。',
  ])
})

test('源码里的中文：字符串、模板和 JSX 里的字都算，注释不算', () => {
  const source = [
    '// 注释里的中文不算',
    "const a = '保存'; /* 也不算 */ const b = `共 ${a} 项`",
    'const c = <p title="标题">正文 {a}</p>',
    "const d = 'plain' + '，'",
  ].join('\n')
  assert.deepEqual(chineseText(source).map(found => [found.line, found.text]), [[2, '保存'], [2, '共'], [2, '项'], [3, '标题'], [3, '正文'], [4, '，']])
})

test('中文只许在文字表、写明的例外和还没做的部分；新写一句就报红，测试和工程工具不管', () => {
  const said = "export const x = '保存'"
  const files = {
    'ui/new-part.js': said, 'model/x.js': said, 'ui/text.js': said, 'ui/text-en.js': said, 'ui/new-part.test.mjs': said,
    'tools/x.mjs': said, 'mcp/server.mjs': said, 'src/agent-prompts.js': said,
    'engine/x.js': said, 'src/x.js': said, 'src/new-editor/x.js': said, 'ui/plain.js': "export const x = 'Save'",
    'ui/broken.js': 'export const = ;',
  }
  const errors = checkVisibleChinese(Object.keys(files), new Map(Object.entries(files)))
  assert.deepEqual(errors.map(error => error.split('：')[0]),
    ['ui/new-part.js:1', 'model/x.js:1', 'engine/x.js:1', 'src/x.js:1', 'src/new-editor/x.js:1', 'ui/broken.js'],
    '新编辑器的宿主（#540）、编辑层的交互和运行时（#542）、应用层的其余部分（#547）做完了，也要报红')
  assert.match(errors[5], /读不懂这个文件/, '读不懂的文件不悄悄放过')
  assert.match(errors[0], /「保存」要放进这一层的文字表，配上英文/)
  assert.equal(languageScope('mcp/server.mjs'), 'exception')
  assert.equal(languageScope('src/editor/App.jsx'), 'checked', '旧编辑器随 #587 拿掉，它的例外也去掉了')
  assert.equal(languageScope('src/new-editor/mount.js'), 'checked')
  assert.equal(languageScope('src/text.js'), 'table')
  assert.equal(languageScope('src/persistenceFeedback.js'), 'checked', '应用层的导出和影片也做完了（#547）')
  assert.equal(languageScope('engine/interaction/flatten.js'), 'checked')
  assert.equal(languageScope('engine/text.js'), 'table')
  assert.equal(languageScope('engine/commands/create-shape.js'), 'checked', '编辑层的命令、剪贴板和检查也做完了（#543）')
})

test('「还没做」名单里的每一行都还有没收进表的中文；做完的那一行要拿掉（#548 要求名单为空）', () => {
  const walk = folder => readdirSync(join(root, folder), { withFileTypes: true }).flatMap(entry =>
    entry.isDirectory() ? walk(join(folder, entry.name)) : [join(folder, entry.name)])
  const files = ['src', 'engine', 'server', 'renderer', 'content-channel', 'desktop'].flatMap(walk).map(path => relative('.', path))
  for (const [rule, ticket] of pendingLanguage) {
    const covered = files.filter(path => languageScope(path) === 'pending' && pendingLanguage.find(([other]) => covers(other, path))[0] === rule)
    const left = covered.some(path => { try { return chineseText(readFileSync(join(root, path), 'utf8')).length > 0 } catch { return false } })
    assert.ok(left, `${rule}（${ticket}）已经没有中文了，从名单里拿掉`)
  }
})

// Each function in a table called with values of each kind it may be given: numbers (or a
// selection's parts, left empty), a list of addresses, a saved name; every sentence it makes.
const samples = [[3, 4], [['https://example.com/a.png', 'https://example.com/b.png']], ['Quarterly']]
const filled = words => samples.flatMap(values => { try { return [words(...values)] } catch { return [] } }).filter(word => typeof word === 'string')
const everyWord = table => Object.values(table).flatMap(words => typeof words === 'string' ? [words]
  : typeof words === 'function' ? filled(words) : everyWord(words))

test('界面层的英文表里没有一个中文字，句子填上值以后也没有（#538）', () => {
  const words = everyWord(enUi.uiTextEn)
  assert.ok(words.length > 400, `英文表只有 ${words.length} 句`)
  assert.deepEqual(words.filter(hasChinese), [])
  assert.equal(enUi.uiTextEn.slidesShow.deck('AI 幻灯片'), 'AI Slides', '新版建的幻灯片名字是中文的默认名，英文下也是默认名')
})

test('放出以后，没有一处还等着别的工单做英文：两张待做名单都只能是空的（#548）', () => {
  assert.deepEqual([languageReleased, shellLanguageReleased], [true, true])
  assert.deepEqual(pendingLanguage, [], '语言检查的待做名单')
  assert.deepEqual([pending.areas, pending.sentences], ['', []], '英文排版检查的待做名单')
})
