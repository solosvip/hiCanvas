import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { placed } from '../content-channel/index.js'

// #876: the marks by which 编辑文本 finds where a word of a page is written (content-channel/page-places.js). What the
// browser makes of them is checked in WebKit: tools/renderer-preview/page-words-steps.mjs.
const MARK = / data-hicanvas-at=(\d+) /g

// What the page is, and the tags that get a mark: none of what only looks like a tag, or has its place taken by another.
const pages = [
  ['属性里的尖括号、没加引号的属性、大写和自己收尾的标签', `<p class="a > b">一</p><IMG src=a.png alt='>'><br/>`, 'p IMG br'],
  ['标签分几行写', '<p\n  class=a\r\n\t>一<b\n>二</b\n></p>', 'p b'],
  ['浏览器自己补的外壳不标；标题里的尖括号是字', '<!DOCTYPE html><html lang=zh><head><title>字 <b></title></head><body class=x><main>一</main></body></html>', 'title main'],
  ['注释里的不算，只写了一半的注释记号后面照算', '<!-- <p>注</p> --><p>一</p><!--><i>二</i><!---><u>三</u>', 'p i u'],
  ['脚本和样式里的不算，结尾标签写得再怪也认', '<script>const a="<p>"</scripts>"\n</SCRIPT ><style>a>b{}</style><p>一', 'script style p'],
  ['输入框里的不算；没有收尾的脚本一直到文件末', '<textarea><p></textarea><p>一</p><script>"<b>"', 'textarea p script'],
  ['模板里外都不标，套着的也一样', '<template><p>一</p><template><i></i></template><b></b></template><p>二</p>', 'p'],
  ['图里自己收尾的样式、整段照抄的字', '<svg viewBox="0 0 1 1"><style/><text>字</text><![CDATA[<p>]]></svg><p>一', 'svg style text p'],
  ['小于号不是标签', 'a < b，1<2 <3 </p ><p>一', 'p'],
  ['自己起名的元素', '<my-card data-x=1><slot-a></slot-a></my-card>', 'my-card slot-a'],
  ['一个标签都没有', '只有字 & 记号 >', ''],
]
for (const [name, page, tags] of pages) {
  test(`字写在哪：${name}`, () => {
    const shown = placed(page), marked = [...shown.matchAll(MARK)].map(([, at]) => page.slice(+at).match(/^<([\w-]+)/)?.[1])
    assert.equal(marked.join(' '), tags)
    assert.equal(shown.replaceAll(MARK, ''), page, '去掉记号就是原文')
  })
}

test('字写在哪：记号紧跟在标签名后面，写的是标签在原文里的位置；每一段标记的两头也报得出来', () => {
  assert.equal(placed('<p>一<!--注--><b>二</b></p>', at => `[${at}]`),
    '[0]<p data-hicanvas-at=0 >[3]一[4]<!--注-->[12][12]<b data-hicanvas-at=12 >[15]二[16]</b>[20][20]</p>[24][24]')
})

test('字写在哪：很大的网页也很快，写坏了的也不会卡住', () => {
  const start = performance.now()
  const card = '<section class="card"><h3>标题</h3><p>一段 <b>字</b></p></section>\n'
  assert.equal(placed(card.repeat(20000)).match(MARK).length, 80000)
  for (const broken of ['<!--', '<script>', '<p a="', "<p a='>", '<p a=', '</', '<![CDATA[', '<p' + ' '.repeat(50), '<svg><style/>']) {
    const page = broken.repeat(20000)
    assert.equal(placed(page).replaceAll(MARK, ''), page, broken)
  }
  assert.ok(performance.now() - start < 5000, `用了 ${Math.round(performance.now() - start)} 毫秒`)
})
