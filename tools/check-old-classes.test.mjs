import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { ALLOWED, checkOldClasses } from './check-old-classes.mjs'

const check = files => checkOldClasses(new Map(Object.entries(files)))

test('代码里写旧编辑器界面的类名报红：选择器里的、引号里的、样式表里的，指到第一处的行', () => {
  const said = check({
    'tools/ui-preview/a.mjs': "const a = 1\nconst i = e.querySelector('svg, .tlui-icon')",
    'tools/renderer-preview/b.mjs': "m.classList.contains('tl-container')",
    'ui/c.css': '.ui-row {}\n.ui-row, .tl-canvas {}',
    'src/d.jsx': '<div className="tlui-menu" />',
  })
  assert.deepEqual(said.map(line => line.split('：')[0]), ['tools/ui-preview/a.mjs:2', 'tools/renderer-preview/b.mjs:1', 'ui/c.css:2', 'src/d.jsx:1'])
})

test('不误伤：旧的样式变量、别的含 tl 的词、记录旧事的文档和读数、清单里放行的文件', () => {
  assert.deepEqual(check({
    'ui/a.css': '.ui-a { color: var(--tl-color-text); }',
    'ui/b.js': "const subtl = '.subtl-mark', handle = 'tl', corner = 'title-bar'",
    'docs/old.mjs': "'.tlui-icon'",
    '版本管理.md': '删掉 `.tlui-*`',
    'tools/ui-preview/x-readings.json': '{"selector": ".tlui-icon"}',
    ...Object.fromEntries([...ALLOWED.keys()].map(path => [path, "'.tlui-icon'"])),
  }), [])
})
