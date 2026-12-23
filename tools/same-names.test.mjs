import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { sameNames, samePlayer } from './ui-preview/same-names.mjs'

const script = 'var K=120,A=4096;var M=e=>e!==null&&e.K<=A;let{size:S,at}=M(K);function E(x){return S(x)+at.K+"A"+K}'
// The same, as the minifier names it after an edit elsewhere (#799).
const renamed = 'var q=120,k=4096;var M=e=>e!==null&&e.K<=k;let{size:E,at}=M(q);function S(x){return E(x)+at.K+"A"+q}'

test('压缩脚本只是换了变量名，改叫法以后一样（#799）', () => {
  assert.notEqual(script, renamed)
  assert.equal(sameNames(script), sameNames(renamed))
})

test('脚本内容真的变了，改叫法以后仍然不一样', () => {
  const changes = [
    ['数字', 'K=120', 'K=121'], ['字符串', '"A"', '"B"'], ['运算', 'e.K<=A', 'e.K<A'], ['属性名', 'e.K', 'e.J'],
    ['解构的属性名', 'size:S', 'side:S'], ['用了另一个变量', 'return S(x)', 'return K(x)'], ['多一句', '+K}', '+K;x++}'],
  ]
  for (const [what, from, to] of changes) {
    const changed = script.replace(from, to)
    assert.notEqual(changed, script, what)
    assert.notEqual(sameNames(changed), sameNames(script), what)
  }
})

test('简写的属性保留属性名，换的只是变量', () => {
  assert.equal(sameNames('var {at}=ab;f({at})'), 'var {at:_1}=_2;_3({at:_1})')
})

test('导出网页里只改播放器那段脚本，别的字原样', () => {
  const page = body => `<p>var K=1</p><script>// hiCanvas offline-slides-bundle sha256:\n${body}</script><script>var K=1</script>`
  assert.equal(samePlayer(page(script)), samePlayer(page(renamed)))
  assert.equal(samePlayer(page(script)).includes('<p>var K=1</p>'), true)
  assert.equal(samePlayer(page(script)).endsWith('<script>var K=1</script>'), true)
})
