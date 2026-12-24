import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { differences, oldOf, turnedAway, withoutFace } from './ui-preview/walks.mjs'
import { given, pieceName, piecesOf, shareOf, stagesOf, themes } from './ui-preview/stages.mjs'
import { against } from './ui-preview/webkit-differences.mjs'
import { readingParts } from './ui-preview/readings-parts.mjs'
import { englishParts, englishTheme } from './ui-preview/english-parts.mjs'
import { narrowPieces, narrowWidths, roundsOf } from './ui-preview/english-narrow.mjs'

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

test('读数检查分几份走：每一份几块，合起来不多不少；不分就都走，分得比块数还多明说不行（#886）', () => {
  assert.deepEqual(shareOf('quick-actions', { part: 1, parts: 1 }), [{ theme: 'light' }, { theme: 'dark' }])
  assert.deepEqual([1, 2].map(part => shareOf('quick-actions', { part, parts: 2 }).map(pieceName)).sort(), [['dark'], ['light']])
  assert.throws(() => shareOf('quick-actions', { part: 1, parts: 3 }), /只有 2 块/)
  const names = Array.from({ length: 3 }, (_, i) => shareOf('main-menu', { part: i + 1, parts: 3 }).map(pieceName)).flat()
  assert.deepEqual(names.sort(), piecesOf('main-menu').map(pieceName).sort())
  assert.equal(new Set(names).size, names.length)
})

test('分几段读的检查：每个主题里旧版有的每一样读数都正好归一段，一样不漏；段里写的旧版都有（#886）', async () => {
  const checks = ['toolbar', ...Object.keys(readingParts)].filter(stagesOf)
  assert.ok(checks.length >= 7)
  for (const check of checks) {
    const known = new Set()
    for (const theme of themes) {
      const walked = piecesOf(check).filter(piece => piece.theme === theme), old = Object.keys(await oldOf(check, theme))
      const named = walked.flatMap(({ stage }) => stagesOf(check)[stage].gives)
      assert.equal(new Set(named).size, named.length, `${check} ${theme} 有读数归了两段`)
      assert.deepEqual(old.filter(name => !named.includes(name)), [], `${check} ${theme} 漏了`)
      old.forEach(name => known.add(name))
    }
    assert.ok(Object.values(stagesOf(check)).every(({ seconds }) => seconds > 0), `${check} 有一段没写要几秒`)
    const all = Object.values(stagesOf(check)).flatMap(({ gives }) => gives)
    assert.deepEqual(all.filter(name => !known.has(name)), [], `${check} 写了旧版没有的`)
  }
})

test('一段的读数只和它自己那几样比：别的段的不算漏，这段少读一样、登记过的变了照样报（#886）', () => {
  const old = { rest: 1, open: { width: 2 }, far: 3 }, groups = [{ why: '字宽', both: { '/open/width': 5, '/far': 4 } }], gives = ['rest', 'open']
  assert.deepEqual(given(old, gives), { rest: 1, open: { width: 2 } })
  assert.equal(given(old), old)
  const left = actual => against(differences(actual, given(old, gives)), groups, 'light', gives).map(({ path, problem }) => `${path} ${problem}`)
  assert.deepEqual(left({ rest: 1, open: { width: 5 } }), [])
  assert.deepEqual(left({ open: { width: 5 } }), ['/rest unlisted'])
  assert.deepEqual(left({ rest: 1, open: { width: 2 } }), ['/open/width stale'])
  assert.deepEqual(left({ rest: 1, open: { width: 5 }, far: 9 }), ['/far unlisted'])
})

test('英文走查也按段走：每一段都在名单上，同一项的几段主题一样（#886）', () => {
  for (const check of ['toolbar', ...Object.keys(readingParts)]) {
    const ids = Object.keys(stagesOf(check) ?? {}).map(stage => `${check}-${stage}`)
    assert.equal(Boolean(englishParts[check]), !ids.length, check)
    for (const id of ids) assert.equal(englishParts[id]?.stage, id.slice(check.length + 1))
    assert.ok(new Set(ids.map(englishTheme)).size <= 1, check)
  }
  assert.equal(englishTheme('toolbar-moved'), 'light')
})

test('英文界面的窄窗口每个宽度分几份走：每一轮正好在一份里，几份都在检查的名单上、主题一样（#886）', () => {
  const rounds = ['全选', '矩形', '图片', '视频', '网页', '影片', '幻灯片', '演示和快捷键'], pieces = [1, 2, 3, 4, 5, 6]
  assert.equal(narrowPieces, pieces.length)
  assert.deepEqual(pieces.flatMap(piece => roundsOf(rounds, piece)).sort(), rounds.toSorted())
  for (const piece of pieces) assert.ok(roundsOf(rounds, piece).length >= 1, `第 ${piece} 份`)
  for (const width of narrowWidths) {
    const ids = pieces.map(piece => `narrow-${width}-${piece}`)
    assert.ok(ids.every(id => englishParts[id]?.width === width), `${width}`)
    assert.equal(new Set(ids.map(englishTheme)).size, 1, `${width}`)
  }
})
