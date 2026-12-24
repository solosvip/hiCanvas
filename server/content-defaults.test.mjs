import '../tools/test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { contentDefaults, shownFontsIn } from './content-defaults.mjs'
import { shownFontList, writtenFonts } from '../content-channel/index.js'
import { authoredLanguage } from './content-references.mjs'

test('中文界面下没写语言的网页补上中文、默认黑体和旧版的控件字号（#774）', () => {
  const head = contentDefaults('<!doctype html><title>x</title><h1>标题</h1>', 'zh-cn')
  assert.match(head, /^<html lang="zh-CN" data-hicanvas-default><style data-hicanvas-default>/)
  assert.ok(head.includes(':where(html){font-family:sans-serif}'))
  assert.ok(head.includes(':where(button,input,select){font:13.3333px Arial}'))
})

test('网页自己写了语言就不另补；英文界面不补中文语言和黑体，控件字号照旧版', () => {
  assert.match(contentDefaults('<html lang="en"><h1>x</h1>', 'zh-cn'), /^<style data-hicanvas-default>.*sans-serif/)
  const english = contentDefaults('<h1>x</h1>', 'en')
  assert.ok(!/<html|sans-serif/.test(english))
  assert.ok(english.includes('13.3333px Arial'))
  assert.ok(!/<html|sans-serif/.test(contentDefaults('<h1>x</h1>')))
})

test('只认网页 <html> 上的语言，注释、脚本和别的属性里的不算', () => {
  for (const page of ['<html lang="ja">', '<HTML class="a" LANG=en>', '<html\n lang>', '<!doctype html><html data-x="1" lang="">']) {
    assert.equal(authoredLanguage(page), true, page)
  }
  for (const page of ['<h1 lang="en">x</h1>', '<!-- <html lang="en"> --><html>', '<script>"<html lang=en>"</script>',
    '<html data-note="lang=en">', '<html xml:lang="en">', '<htmlx lang="en">']) {
    assert.equal(authoredLanguage(page), false, page)
  }
})

// One row of the table per line: what the page writes, what a Chinese and an English UI show (#848).
const lists = [
  ['-apple-system, sans-serif', 'hicanvas-no-apple-system, sans-serif', 'hicanvas-no-apple-system, sans-serif'],
  ['-apple-system,"PingFang SC",sans-serif', 'hicanvas-no-apple-system,"PingFang SC",sans-serif', 'hicanvas-no-apple-system,"PingFang SC",sans-serif'],
  ['-apple-system', 'hicanvas-no-apple-system,hicanvas-sans,sans-serif', 'hicanvas-no-apple-system'],
  ['-apple-system, BlinkMacSystemFont, "Segoe UI"', 'hicanvas-system,hicanvas-chinese,-apple-system, BlinkMacSystemFont, "Segoe UI"', null],
  ['-apple-system, system-ui', 'hicanvas-system,hicanvas-chinese,-apple-system, system-ui', null],
  ['BlinkMacSystemFont, sans-serif', 'hicanvas-system,hicanvas-chinese,system-ui,hicanvas-ui,BlinkMacSystemFont, sans-serif',
    'system-ui,hicanvas-ui,BlinkMacSystemFont, sans-serif'],
  ['system-ui', 'hicanvas-system,hicanvas-chinese,system-ui', null],
  ['"Inter", system-ui', '"Inter", hicanvas-system,hicanvas-chinese,system-ui', null],
  ['"system-ui", serif', null, null],
  ['"-apple-system", serif', '"hicanvas-no-apple-system", serif', '"hicanvas-no-apple-system", serif'],
  ['-apple-system-body', null, null],
  ['"PingFang SC", sans-serif', null, null],
]

test('字体名按表换：中文、英文界面各一列，拿掉换上去的就和原来一字不差（#848）', () => {
  for (const [written, chinese, english] of lists) {
    for (const [language, shown] of [['zh-cn', chinese], ['en', english]]) {
      assert.equal(shownFontList(written, language), shown ?? written, `${language} ${written}`)
      assert.equal(writtenFonts(shownFontList(written, language)), written)
    }
  }
})

test('只换样式里的字体声明：正文、脚本、注释、content 字符串和 @font-face 里的不动', () => {
  const left = [
    '<p>font-family: -apple-system, BlinkMacSystemFont</p>', '<code>style="font-family: system-ui"</code>',
    '<script>el.style.fontFamily = "system-ui"; const s = "<style>a{font:1px system-ui}</style>"</script>',
    '<!-- <p style="font-family: system-ui"> -->', '<textarea>font-family: system-ui;</textarea>',
    '<style>a::after{content:"; font-family: -apple-system"}</style>', '<style>/* font-family: system-ui; */</style>',
    '<style>@font-face{font-family: system-ui; src: url(a.woff)}</style>', '<p data-font="system-ui" title="font: system-ui">x</p>',
    '<style>system-ui{color:red} a:hover{color:blue}</style>',
  ]
  for (const html of left) assert.equal(shownFontsIn(html, 'zh-cn'), html, html)
})

test('样式块、简写、变量、style 属性（含实体引号）和 SVG 的字体属性都换，换回来一字不差', () => {
  const pages = [
    ['<style>body{color:red;font:400 14px/1.5 -apple-system,sans-serif}</style>', 'font:400 14px/1.5 hicanvas-no-apple-system,sans-serif'],
    ['<style>:root{--sans: -apple-system, BlinkMacSystemFont}</style>', '--sans: hicanvas-system,hicanvas-chinese,-apple-system'],
    ['<p style="font-family: -apple-system, \'Segoe UI\'">x</p>', 'hicanvas-no-apple-system, \'Segoe UI\''],
    ['<p style="font-family: &quot;Inter&quot;, system-ui !important">x</p>', '&quot;Inter&quot;, hicanvas-system,hicanvas-chinese,system-ui !important'],
    ['<p style=\'font-family:&quot;BlinkMacSystemFont&quot;\'>x</p>', 'hicanvas-system,hicanvas-chinese,system-ui,hicanvas-ui,&quot;BlinkMacSystemFont&quot;'],
    ['<svg><text font-family="system-ui">x</text></svg>', 'font-family="hicanvas-system,hicanvas-chinese,system-ui"'],
    ['<style media="all">\n  /* 标题 */\n  h1 { font-family: system-ui }\n</style>', 'font-family: hicanvas-system,hicanvas-chinese,system-ui }'],
  ]
  for (const [html, part] of pages) {
    const shown = shownFontsIn(html, 'zh-cn')
    assert.ok(shown.includes(part), shown)
    assert.equal(writtenFonts(shown), html)
  }
})

test('引擎重新写过的声明（逗号后多了空格）也换得回去', () => {
  const shown = 'font-family: hicanvas-system, hicanvas-chinese, system-ui, hicanvas-ui, BlinkMacSystemFont'
  assert.equal(writtenFonts(shown), 'font-family: BlinkMacSystemFont')
  assert.equal(writtenFonts('font: 1em hicanvas-no-apple-system, hicanvas-sans, sans-serif'), 'font: 1em -apple-system')
})

// Which face the old kernel drew each weight with, as it answered on 2026-12-23 (CSS.getPlatformFontsForNode).
const faces = { 100: 'Ultralight', 200: 'Thin', 300: 'Thin', 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Semibold', 900: 'Semibold' }
test('中文界面下给出两家字体：英文用系统字，中文每档粗细都用旧版那一档苹方；英文界面不给', () => {
  const written = /@font-face\{font-family:([^;]+);src:local\("([^"]+)"\);font-weight:(\d+)(?: (\d+))?([^}]*)\}/g
  const given = [...contentDefaults('<p>x</p>', 'zh-cn').matchAll(written)]
    .map(([, family, name, from, to = from, rest]) => ({ family, name, from, to, rest }))
  const at = (family, weight, italic = false) => given.filter(one =>
    one.family === family && one.from <= weight && weight <= one.to && one.rest.includes('font-style:italic') === italic)
  for (const [weight, name] of Object.entries(faces)) {
    assert.deepEqual(at('hicanvas-system', weight).map(one => one.name), ['System Font'])
    assert.deepEqual(at('hicanvas-chinese', weight).map(one => one.name), [`PingFangSC-${name}`])
    assert.deepEqual(at('hicanvas-system', weight, true).map(one => one.name), [weight === '400' ? 'System Font Regular Italic' : 'hicanvas-none'])
  }
  assert.equal(at('hicanvas-chinese', '400', true).length, 0)
  assert.ok(!contentDefaults('<p>x</p>', 'en').includes('@font-face'))
})
