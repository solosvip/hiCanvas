import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { checkIconLibrary, checkIconSources, iconNamesIn } from './check-icon-library.mjs'

const pinned = (extra = {}) => ({ dependencies: { lucide: '1.24.0', react: '^19.0.0', ...extra }, devDependencies: { 'lucide-react': '1.24.0', 'iconv-lite': '1.0.0' } })

test('画板的图标只有一套 Lucide：本仓库的 package.json 通过', () => {
  assert.deepEqual(checkIconLibrary(JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))), [])
  assert.deepEqual(checkIconLibrary(pinned()), [], '名字里只是带 icon 字样的别的包不算')
})

test('引入别的图标库报错，界面和渲染层的 Lucide 版本不同或没锁死也报错', () => {
  for (const name of ['@phosphor-icons/react', 'react-icons', '@tabler/icons', '@fluentui/svg-icons', 'lucide-static', '@heroicons/react', '@mui/icons-material', 'remixicon', 'feather-icons']) {
    assert.match(checkIconLibrary(pinned({ [name]: '1.0.0' })).join('\n'), new RegExp(`不能引入 ${name.replace(/[/@]/g, '\\$&')}`), name)
  }
  assert.match(checkIconLibrary({ dependencies: { lucide: '1.24.0' } }).join('\n'), /要一起用/)
  assert.match(checkIconLibrary({ dependencies: { 'lucide-react': '1.24.0' } }).join('\n'), /要一起用/)
  assert.deepEqual(checkIconLibrary({ dependencies: { react: '19.0.0' } }), [], '还没用图标的仓库不报')
  assert.match(checkIconLibrary({ dependencies: { lucide: '1.24.0', 'lucide-react': '1.25.0' } }).join('\n'), /同一个确切版本/)
  assert.match(checkIconLibrary({ dependencies: { lucide: '^1.24.0', 'lucide-react': '^1.24.0' } }).join('\n'), /同一个确切版本/)
})

test('图标不能手画：SVG 文件、引用 SVG 文件、代码和样式里的 SVG 图、界面里写出的线条都报错', () => {
  const check = (path, text) => checkIconSources([path], new Map([[path, text]])).join('\n')
  assert.match(checkIconSources(['src/assets/star.svg'], new Map()).join('\n'), /不放 SVG 图标文件/)
  const files = [
    "import star from './star.svg?raw'", "import star from './star.svg'", "const url = new URL('./star.svg', import.meta.url)",
    "const all = import.meta.glob('../assets/*.svg', { eager: true })", 'const star = require("./star.svg")', '<img src="./star.svg" />',
  ]
  for (const text of files) {
    assert.match(check('src/editor/Toolbar.jsx', text), /不引用 SVG 文件/, text)
  }
  assert.match(check('src/styles/cowart-1.css', '.a { background: url(../assets/star.svg) }'), /不引用 SVG 文件/)
  assert.match(check('src/styles/cowart-1.css', '.a { mask: url("data:image/svg+xml,%3Csvg%3E") }'), /不写 SVG 图/)
  assert.match(check('src/editor/Toolbar.jsx', 'const star = "data:image/svg+xml;base64,PHN2Zz4="'), /不写 SVG 图/)
  const drawn = [
    '<svg viewBox="0 0 24 24"><path d="M5 12h14" /></svg>', "h('circle', { r: 2 })", 'h("circle", { r: 2 })', "doc.createElementNS(svg, 'path')",
    'React.createElement("rect", { width: 4 })', "const Star = [['path', { d: 'M12 2l3 7' }]]", 'const Star = [["path", { d: "M12 2l3 7" }]]',
  ]
  for (const text of drawn) {
    assert.match(check('src/editor/Toolbar.jsx', text), /不手画图标/, text)
    assert.match(check('renderer/text-toolbar.js', text), /登记进 tools\/check-icon-library\.mjs/, text)
  }
  assert.equal(check('renderer/geo.js', drawn[1]), '', '登记过的画形状文件可以画')
  assert.equal(check('renderer/text-toolbar.js', "for (const [tag, attributes] of icons[id]) doc.createElementNS(svg, tag)"), '', '从 Lucide 数据造出的图标不算手画')
  assert.equal(check('tools/renderer-preview/page.jsx', drawn[0]), '', '工程工具不在范围内')
  assert.equal(check('src/editor/Toolbar.jsx', "createElement('div', { className: 'path' })"), '', '类名叫 path 的普通元素不算')
  assert.match(check('renderer/icons.js', "import { X } from 'lucide'\nexport const A = []"), /图标入口不引用任何东西/)
  assert.match(check('renderer/icons.js', "export * from './cursors.js'"), /图标入口不引用任何东西/)
  assert.equal(check('renderer/icons.js', "export const A = Object.freeze([['path', { d: 'M5 12h14' }]])"), '', '图标入口里画图标')
  assert.equal(check('src/editor/Toolbar.jsx', "<Rocket aria-hidden /> <TldrawUiButtonIcon icon=\"check\" />"), '')
})

test('读出界面要的 tldraw 图标名：直接写的、条件里的、名字以 icon 结尾的常量', () => {
  const source = `
    const statusIcon = status === 'sent' ? 'check' : status === 'error' ? 'warning-triangle' : icon
    const tool = { id: 'image', icon: 'tool-media', label: 'tool-label' }
    const other = { icon: \`geo-star\`, iconSize: 'small' }
    export const A = () => <>
      <TldrawUiButtonIcon icon="cross-2" /><TldrawUiButtonIcon icon={busy && 'tool-highlight'} /><X icon={Rocket} title="menu" />
    </>
  `
  assert.deepEqual(iconNamesIn(source).sort(), ['check', 'cross-2', 'geo-star', 'tool-highlight', 'tool-media', 'warning-triangle'])
})
