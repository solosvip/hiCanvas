import './test-sandbox.mjs'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkImportCycles } from './check-import-cycles.mjs'

const check = files => checkImportCycles(new Map(Object.entries(files)))
const advice = '按职责理清方向：低层模块不引用高层，公开入口只转出、不被内部模块引回。'

test('没有互相引用时不报；单向的层层引用、引用包、动态 import() 和注释里的字都不算', () => {
  assert.deepEqual(check({
    'app/index.js': "import { a } from './a.js'\nimport React from 'react'\nexport * from './b.mjs'",
    'app/a.js': "import { b } from './b.mjs'\nconst later = () => import('./index.js')\n// import x from './index.js'",
    'app/b.mjs': "export const b = 'import { a } from \"./a.js\"'",
    'notes.md': "import x from './app/index.js'",
  }), [])
})

test('互相引用的一组文件报一次，写出绕回来的那一圈；转出（export from）也算', () => {
  assert.deepEqual(check({
    'r/geometry.js': "export { createIndex } from './index-tree.js'\nexport function camera() {}",
    'r/index-tree.js': "import { camera } from './geometry.js'\nexport const createIndex = () => camera()",
    'r/bounds.js': "import { line } from './line.js'\nexport const bounds = () => line()",
    'r/line.js': "import { bind } from './bind.js'\nexport const line = () => bind()",
    'r/bind.js': "import { bounds } from './bounds.js'\nexport const bind = () => bounds()",
    'r/free.js': "import { bounds } from './bounds.js'",
  }), [
    `模块互相引用（循环依赖）：r/bind.js → r/bounds.js → r/line.js → r/bind.js。${advice}`,
    `模块互相引用（循环依赖）：r/geometry.js → r/index-tree.js → r/geometry.js。${advice}`,
  ])
})

test('省略后缀、目录的 index.js、上一级目录和自己引用自己都认得；读不出的文件报出来', () => {
  assert.deepEqual(check({
    'a/x.jsx': "import { y } from '../b/y'\nexport const X = () => <div/>",
    'b/y.js': "import { x } from '../a'\nexport const y = 1",
    'a/index.js': "export * from './x.jsx'",
    'self.mjs': "import * as self from './self.mjs'\nexport const me = () => self",
    'broken.js': 'import {',
  }), [
    'broken.js：读不出它的引用（Unexpected token (1:8)）。',
    `模块互相引用（循环依赖）：a/index.js → a/x.jsx → b/y.js → a/index.js。${advice}`,
    `模块互相引用（循环依赖）：self.mjs → self.mjs。${advice}`,
  ])
})
