import './test-sandbox.mjs'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { importSpecifiers } from './source-imports.mjs'

const text = [
  "import a from './a.js'",
  "import './side.css'",
  "export { b } from '../b.js'",
  "export * from 'pkg'",
  'export const c = 1',
  "const later = () => import('./later.js')",
  'const named = name => import(name)',
  'const dated = () => import(`./${name}.js`)',
  "const view = () => <div title=\"import x from './no.js'\"/>",
  "// import y from './comment.js'",
].join('\n')

test('读出静态引用和转出的来源，按写的顺序；没有来源的 export、字符串和注释里的字不算', () => {
  assert.deepEqual(importSpecifiers(text), ['./a.js', './side.css', '../b.js', 'pkg'])
})

test('要动态引用时再加上每个 import()，没写成字面字符串的记作 null', () => {
  assert.deepEqual(importSpecifiers(text, { dynamic: true }), ['./a.js', './side.css', '../b.js', 'pkg', './later.js', null, null])
})
