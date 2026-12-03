import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { checkIconLibrary } from './check-icon-library.mjs'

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
