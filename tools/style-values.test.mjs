import './test-sandbox.mjs'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { styleLiterals, addedStyleLiterals } from './style-values.mjs'

test('新增 CSS 尺寸、颜色及 JSX 内联样式必须使用令牌', () => {
  assert.deepEqual(styleLiterals('new.css', '.a{width:12px;color:red;padding:var(--spacing-md)}'), ['color:red', 'width:12px'])
  assert.deepEqual(styleLiterals('New.jsx', 'const C=()=> <div style={{padding:12,color:"#fff",width:"var(--size)"}}/>'), ['color:#fff', 'padding:12'])
})

test('既有样式允许逐步令牌化，不能复制既有字面量扩大例外', () => {
  assert.deepEqual(addedStyleLiterals(['width:12px'], ['width:12px', 'height:12px']), [])
  assert.deepEqual(addedStyleLiterals(['width:12px', 'width:12px'], ['width:12px']), ['width:12px'])
  assert.deepEqual(styleLiterals('User.jsx', 'const shape={x:10,color:"#fff"}; const C=()=> <div/>'), [])
})

// #422: a percentage other than the whole (100%) or nothing (0%) is a chosen value; so is a
// duration. Both must come from DESIGN.md like any size or colour (durations: its motion group).
test('百分比（除 0% 和 100%）和时长也算字面量，引用令牌的不算', () => {
  const css = `.a{width:50%;left:-12.5%;transition:opacity 150ms;animation-delay:.2s}
    .b{width:100%;height:0%;top:calc(100% + var(--spacing-sm));animation:x var(--motion-toast-in) ease-in-out;transition-duration:0s}`
  assert.deepEqual(styleLiterals('new.css', css), ['animation-delay:.2s', 'left:-12.5%', 'transition:opacity 150ms', 'width:50%'])
  const jsx = 'const C=()=> <div style={{width:"50%",height:"100%",transition:"top 1.5s",transformOrigin:"80% 20%"}}/>'
  assert.deepEqual(styleLiterals('New.jsx', jsx), ['transition:top 1.5s', 'width:50%'])
  assert.deepEqual(styleLiterals('new.css', '.a{width:1000%;margin:100.5%;animation-name:fade-2s}'), ['margin:100.5%', 'width:1000%'])
  // Where a drawing turns is part of that drawing, not a style value.
  assert.deepEqual(styleLiterals('new.css', '.a{transform-box:fill-box;transform-origin:5% 100%}'), [])
})

// #459: how many columns is structure; the widths and gaps are still tokens.
test('分几栏（column-count）是结构，不算字面量；栏宽、栏距仍要令牌', () => {
  assert.deepEqual(styleLiterals('new.css', '.a{column-count:3}.b{column-count:2}'), [])
  assert.deepEqual(styleLiterals('new.css', '.a{column-gap:64px;column-width:200px}'), ['column-gap:64px', 'column-width:200px'])
  assert.deepEqual(styleLiterals('new.css', '.a{column-count:3px}'), ['column-count:3px'])
})

// #437: the interface layer writes its elements with createElement in .js files.
test('界面层 .js 里 createElement 的内联样式同样要用令牌', () => {
  const js = "h('div', { style: { padding: 12, color: '#fff', width: 'var(--size)' } }, h('span', { title: '12px' }))"
  assert.deepEqual(styleLiterals('ui/kit/a.js', js), ['color:#fff', 'padding:12'])
  assert.deepEqual(styleLiterals('ui/kit/b.js', "export const marks = { x: 12, color: '#fff' }"), [])
})

// #708: what a font face is (a system font's file, its weight, the letters it holds) is not a style value.
test('@font-face 里写的字体文件、粗细和字符范围不算字面量，规则里的照样要令牌', () => {
  const css = `@supports (font: -apple-system-body) {
    @font-face { font-family: "hiCanvas CJK"; src: local("PingFangSC-Medium"); font-weight: 500; unicode-range: U+4E00-9FFF; }
    .a { font-weight: 500; line-height: 20px; }
  }`
  assert.deepEqual(styleLiterals('new.css', css), ['font-weight:500', 'line-height:20px'])
})
