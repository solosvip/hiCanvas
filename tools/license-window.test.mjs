import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { noticePage } from '../desktop/license-window.mjs'
import { menuTemplate } from '../desktop/menu.mjs'

const directory = '/Applications/hi Canvas.app/Contents/Resources/third-party-licenses'
const page = name => `file:///Applications/hi%20Canvas.app/Contents/Resources/third-party-licenses/${name}`

test('只认声明页和运行环境许可（应用带的 Node），别的本机文件一律不是声明页', () => {
  for (const name of ['index.html', 'index.html#license-1', 'index-en.html', 'LICENSE.node.txt']) {
    assert.equal(noticePage(page(name), directory), true, name)
  }
  const others = [page('packages.json'), page('../app'), page('LICENSE.electron.txt'), page('index.html?x=1'), page('sub/index.html'),
    'file:///etc/passwd', 'file:///index.html', 'https://example.test/index.html', page('index.html').replace('file://', 'https://example.test'),
    'data:text/html,x', 'javascript:alert(1)', 'not a url', '']
  for (const value of others) assert.equal(noticePage(value, directory), false, value)
})

test('桌面菜单有声明入口', () => {
  const open = { connection() {}, licenses() {} }
  const [app] = menuTemplate({ licenses: '第三方许可声明…' }, open)
  assert.ok(app.submenu.some(item => item.label === '第三方许可声明…' && item.click === open.licenses))
})
