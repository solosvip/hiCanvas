import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { atom } from '@tldraw/state'
import { createCanvasSnapshot, createCanvasStore } from '../model/index.js'
import { mountCanvasMinimap } from '../renderer/index.js'
import { checkedLanguage, describeRender, renderError, renderFault, renderWords, saidOf } from '../renderer/words.js'
import { LanguageProvider, sayIn } from '../renderer/language.js'
import { FilmBar, filmBarLook } from '../renderer/film-bar.js'
import { textFormats } from '../renderer/text-formatting.js'
import { contentText } from '../content-channel/wording.js'
import { contentError, contentFault, describeContent, receivedError, recognizedSaid } from '../content-channel/words.js'
import { describe } from '../src/app-language.js'
import { hasChinese } from './check-language.mjs'

// #545 (spec #536): what the renderer and the content channel draw and say follows the 界面语言.
// A failure keeps its 简体中文 message for logs and the old app; where it is shown it is said in the
// language in use, by the table of the layer it is one of.

test('渲染层的出错：消息照旧是中文，显示时按界面语言说；要填的值和嵌在里面的出错一起说', t => {
  t.mock.method(console, 'warn', () => {})
  const omitted = renderError('output.imagesOmitted', [3])
  assert.ok(hasChinese(omitted.message), '消息还是中文，旧版和日志照旧')
  assert.equal(describeRender(omitted, 'en'), '3 outside images weren’t read and are shown as placeholders.')
  assert.equal(describeRender(renderError('output.imagesOmitted', [1]), 'en'), '1 outside image wasn’t read and is shown as a placeholder.')
  assert.equal(describeRender(omitted, 'zh-cn'), omitted.message, '中文说出来就是消息本身')
  const fonts = renderError('fonts.failed', [saidOf(renderError('fonts.missing'))])
  assert.equal(describeRender(fonts, 'en'), 'The board’s fonts couldn’t be loaded. Open the board again: A font file of the board is missing.')
  const tooLarge = renderError('output.tooLarge', [], { code: 'export-size-limit', width: 9000 })
  assert.deepEqual([tooLarge.code, tooLarge.width], ['export-size-limit', 9000], '别的属性照旧带着')
  const fault = renderFault('camera', 'The camera needs finite coordinates.')
  assert.deepEqual([fault.message, fault.code, fault.detail], ['这一步没做成（camera）。', 'camera', 'The camera needs finite coordinates.'])
  assert.equal(describeRender(fault, 'en'), 'This step didn’t work (camera).')
  assert.equal(describeRender({ message: 'Uncaught TypeError' }, 'en'), 'Uncaught TypeError', '不是渲染层的照它自己的话')
})

test('内容通道那边传过来的只是中文句子：认得出是哪一句，换成英文；程序毛病认得出是哪一部分；网页自己说的照原样', t => {
  t.mock.method(console, 'warn', () => {})
  const timedOut = recognizedSaid(contentText.film.timedOut.render)
  assert.equal(timedOut.wording.key, 'content.film.timedOut.render')
  assert.equal(describeContent(timedOut, 'en'), 'Rendering the film took too long.')
  const fault = recognizedSaid(contentText.fault('content-command'))
  assert.equal(fault.code, 'content-command')
  assert.equal(describeContent(fault, 'en'), 'This step didn’t work (content-command).')
  const own = recognizedSaid('Uncaught TypeError: x is not a function')
  assert.deepEqual(own, { message: 'Uncaught TypeError: x is not a function' }, '网页自己的话不当成通道的')
  assert.equal(describeContent(own, 'en'), own.message)
  const busy = receivedError(contentText.capture.busy, { code: 'CHANNEL_BUSY' })
  assert.deepEqual([busy.message, busy.code], [contentText.capture.busy, 'CHANNEL_BUSY'])
  assert.equal(describeContent(busy, 'en'), 'Capturing is busy. Try again in a moment.')
  assert.equal(describeContent(contentError('edit.ended'), 'en'), 'Editing the page has ended.')
  assert.equal(describeContent(contentFault('content-timeout'), 'en'), 'This step didn’t work (content-timeout).')
})

test('应用说出错时，渲染层和内容通道的交给它们自己的表', t => {
  t.mock.method(console, 'warn', () => {})
  const notReady = renderError('content.hostNotReady')
  assert.equal(describe(notReady, 'en'), 'The content host isn’t ready, so the web page can’t be loaded.')
  assert.equal(describe(notReady, 'zh-cn'), notReady.message)
  assert.equal(describe(contentError('film.cancelled'), 'en'), 'Film export canceled.')
  assert.equal(describe(renderFault('output', 'Export padding must be non-negative.'), 'en'), 'This step didn’t work (output).')
})

test('影片播放条的名字和它显示的出错跟着界面语言；同一句在中文里一字不差', () => {
  const status = { duration: 3, currentTime: 0, playing: false, muted: false, ready: false, error: contentText.film.unsupported }
  const english = filmBarLook(status, { language: 'en' })
  assert.deepEqual([english.play.label, english.mute.label], ['Play film', 'Mute film'])
  assert.match(english.error, /^The film has no CowartFilm player/)
  assert.equal(english.play.title, english.error)
  const chinese = filmBarLook(status)
  assert.deepEqual([chinese.play.label, chinese.error], ['播放影片', contentText.film.unsupported])
  assert.equal(sayIn('en')(contentText.film.cancelled), 'Film export canceled.')
  const markup = renderToStaticMarkup(createElement(LanguageProvider, { language: atom('language', 'en') },
    createElement(FilmBar, { channel: null, duration: 3, muted: true, editing: false, locked: false, onMute() {} })))
  assert.match(markup, /aria-label="Play film"/)
  assert.match(markup, /aria-label="Film progress"/)
  assert.ok(!hasChinese(markup), markup)
})

test('文字格式条每种格式两种语言都有名字；界面语言只认中文和英文', t => {
  t.mock.method(console, 'warn', () => {})
  for (const language of ['zh-cn', 'en']) {
    const { formats } = renderWords(language).text
    for (const format of textFormats) assert.ok(formats[format.id]?.trim(), `${language} ${format.id}`)
  }
  assert.equal(renderWords('en').text.withKeys('Bold', '⌘B'), 'Bold (⌘B)')
  assert.equal(checkedLanguage('en'), 'en')
  assert.throws(() => checkedLanguage('fr'), { code: 'renderer', detail: /zh-cn, en/ })
})

// A page with only what the minimap touches; its canvas writes down its names.
function minimap(options) {
  const canvases = []
  const createElement = () => {
    const names = {}
    const canvas = {
      dataset: {}, names, remove() {}, setAttribute(name, value) { names[name] = value },
      getContext: () => new Proxy({}, { get: () => () => {} }), getBoundingClientRect: () => ({ width: 152, height: 88 }),
    }
    canvases.push(canvas); return canvas
  }
  const defaultView = {
    devicePixelRatio: 1, requestAnimationFrame() {}, cancelAnimationFrame() {},
    getComputedStyle: () => ({ getPropertyValue: name => name.startsWith('--radius') ? '4px' : 'rgb(1, 2, 3)' }),
  }
  const store = createCanvasStore()
  store.loadStoreSnapshot(createCanvasSnapshot())
  const pageId = store.allRecords().find(record => record.typeName === 'page').id
  const map = mountCanvasMinimap({ ownerDocument: { defaultView, createElement }, append() {} }, { store, pageId, ...options })
  return { map, canvases }
}

test('小地图的读屏名字跟着界面语言，换语言不重新挂载', t => {
  t.mock.method(console, 'warn', () => {})
  const { map, canvases } = minimap({ language: 'en' })
  const [screen] = canvases, count = canvases.length
  assert.equal(screen.names['aria-label'], 'Board minimap. Drag or double-click to move there; arrow keys pan.')
  map.setLanguage('zh-cn')
  assert.equal(screen.names['aria-label'], renderWords('zh-cn').board.minimap)
  assert.equal(canvases.length, count, '还是原来那几块画布')
  assert.throws(() => map.setLanguage('fr'), { code: 'renderer' })
  assert.equal(minimap().canvases[0].names['aria-label'], renderWords('zh-cn').board.minimap, '没说语言时是中文')
})
