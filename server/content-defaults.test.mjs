import '../tools/test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { contentDefaults } from './content-defaults.mjs'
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
