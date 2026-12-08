import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { cowartImageSlideHtml, cowartSlidesPlayerHtml, slidesExportName } from '../src/slides-export-html.js'
import { createSlidesExport } from '../src/new-editor/slides-export.js'
import { renderCowartFilmMp4 } from '../src/filmExport.js'
import { filmExportDimensions } from '../src/filmExportSize.js'
import { FILM_STYLES } from '../src/filmConfig.js'
import { appWords, describe } from '../src/app-language.js'
import { hasChinese } from './check-language.mjs'

// #547 (spec #536): what is written into an exported file follows the 界面语言 at the moment of the
// export, and what an export says when it fails is said in the language in use; in 简体中文 all of
// it is word for word what it was.
const sha = text => createHash('sha256').update(text).digest('hex')
const pages = ['pages/page-01.html', 'pages/page-02.html'], player = 'function hiCanvasOfflineSlides(){}'
const picture = 'data:image/png;base64,iVBORw0K'

test('导出的幻灯片网页按导出那一刻的语言写：语言标记和翻页按钮的名字；中文和以前一字不差', () => {
  const chinese = cowartSlidesPlayerHtml('发布会', pages, player)
  assert.equal(sha(chinese), 'e66904fdcebc530a1a9b6f69d12d9c6fffaa234d6178d9c8761d1a21bb907e7b', '中文的 Play.html 和以前一字不差')
  assert.equal(cowartSlidesPlayerHtml('发布会', pages, player, 'zh-cn'), chinese)
  const english = cowartSlidesPlayerHtml('Launch', pages, player, 'en')
  for (const part of ['<html lang="en">', 'aria-label="Page Controls"', 'aria-label="Previous Page"', 'aria-label="Next Page"']) {
    assert.ok(english.includes(part), part)
  }
  assert.ok(!hasChinese(english), english)
  const page = cowartImageSlideHtml(picture, '发布会 · 1')
  assert.equal(sha(page), '1626de7cd4e23ad7dfb0b7b66607d12e47a4e0d3dbdde3a7eab2deaaedcd6fa5', '中文的图片页和以前一字不差')
  assert.equal(cowartImageSlideHtml(picture, '发布会 · 1', 'zh-cn'), page)
  assert.match(cowartImageSlideHtml(picture, 'Launch · 1', 'en'), /^<!doctype html>\n<html lang="en">/)
})

test('离线播放器没准备好是程序毛病：一句「这一步没做成」，详细英文进日志', t => {
  t.mock.method(console, 'warn', () => {})
  assert.throws(() => cowartSlidesPlayerHtml('Launch', pages, '', 'en'), error => {
    assert.deepEqual([describe(error, 'en'), error.message], ['This step didn’t work (slides-player).', '这一步没做成（slides-player）。'])
    return true
  })
})

// A slide set as the toolbar exports it, with one picture page; `name` its name.
function exporting(name, language) {
  const deck = { id: 'shape:deck', typeName: 'shape', type: 'frame', props: { w: 900, h: 300, name }, meta: { cowartAiSlides: true } }
  const image = { id: 'shape:image', typeName: 'shape', type: 'image', parentId: deck.id, x: 20, y: 20, index: 'a1',
    props: { w: 300, h: 200, assetId: 'asset:photo' }, meta: {} }
  const store = new Map([deck, image, { id: 'asset:photo', typeName: 'asset', type: 'image', props: { src: picture } }].map(r => [r.id, r]))
  const saved = []
  const exportSlides = createSlidesExport({
    session: { store: { get: id => store.get(id), allRecords: () => [...store.values()] } }, document: 'window', host: 'board', theme: () => 'light',
    channel: {
      saveExport: async file => { saved.push(file); return { ok: true, directoryName: file.directoryName } },
      prepareSlides: async written => ({ pages: written.map(page => page.html), playerScript: player }),
    },
    language,
  })
  return { saved, done: exportSlides(deck.id, 'html') }
}
const decoded = dataUrl => Buffer.from(dataUrl.split(',')[1], 'base64').toString()

test('没起名字的幻灯片，导出的文件夹按导出那一刻的语言叫；起了名字的照名字，旧版的英文默认名照旧', async () => {
  assert.equal(slidesExportName({ props: { name: ' ' } }), 'AI 幻灯片')
  const english = exporting('', () => 'en')
  await english.done
  assert.deepEqual([...new Set(english.saved.map(file => file.directoryName))], ['AI Slides'])
  const [picturePage, play] = english.saved.map(file => decoded(file.dataUrl))
  assert.match(picturePage, /<html lang="en">[\s\S]*<title>AI Slides · 1<\/title>/)
  assert.match(play, /<html lang="en">[\s\S]*aria-label="Next Page"/)
  const chinese = exporting('', () => 'zh-cn')
  await chinese.done
  assert.deepEqual([...new Set(chinese.saved.map(file => file.directoryName))], ['AI 幻灯片'])
  assert.match(decoded(chinese.saved.at(-1).dataUrl), /<html lang="zh-CN">[\s\S]*aria-label="下一页"/)
  for (const [name, language] of [['AI Slides', 'zh-cn'], ['发布会', 'en']]) {
    const named = exporting(name, () => language)
    await named.done
    assert.equal(named.saved[0].directoryName, name, `${name} 照存着的名字`)
  }
})

test('导出影片的出错按界面语言说；中文消息照旧；尺寸、时长这种界面给不出的是程序毛病', async t => {
  t.mock.method(console, 'warn', () => {})
  const codec = await renderCowartFilmMp4({ html: '', width: 10, height: 10, duration: 1, taskTimeout: 2000 }).catch(error => error)
  assert.equal(codec.message, '当前浏览器不支持 H.264 MP4 编码，请使用支持 WebCodecs 的新版浏览器导出。')
  assert.equal(describe(codec, 'en'), 'This browser can’t encode H.264 MP4. Export from a newer browser that supports WebCodecs.')
  const length = await renderCowartFilmMp4({ html: '', width: 10, height: 10, duration: 0 }).catch(error => error)
  assert.deepEqual([describe(length, 'en'), length.detail], ['This step didn’t work (film).', 'A film must be 1 to 120 seconds long.'])
  assert.throws(() => filmExportDimensions(Number.NaN, 10), { message: '这一步没做成（film）。' })
  for (const key of ['filmAudioCodec', 'filmCancelled', 'filmSoundtrackInvalid', 'filmSilent', 'filmPageReloaded', 'filmPageGone',
    'filmPageNavigated', 'filmExportEnded']) {
    const english = appWords('en').errors[key]
    assert.ok(typeof english === 'string' && english && !hasChinese(english), key)
  }
})

test('影片风格的名字和说明两种语言都有，和风格一一对应；中文和旧版一样', () => {
  const ids = FILM_STYLES.map(style => style.id)
  assert.deepEqual(ids, ['product-launch', 'kinetic-type', 'abstract-physics', 'editorial-story', 'data-flow'])
  assert.deepEqual(Object.keys(appWords('zh-cn').legacy.films), ids)
  assert.deepEqual(appWords('zh-cn').legacy.films['data-flow'], ['数据流', '粒子、路径与信息可视化'])
  for (const id of ids) assert.ok(appWords('en').legacy.films[id].every(words => words && !hasChinese(words)), id)
})
