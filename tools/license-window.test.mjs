import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { EventEmitter } from 'node:events'
import { createLicenseWindow, noticePage } from '../desktop/license-window.mjs'

const directory = '/Applications/hi Canvas.app/Contents/Resources/third-party-licenses'
const page = name => `file:///Applications/hi%20Canvas.app/Contents/Resources/third-party-licenses/${name}`

function fixture({ fail, failReload } = {}) {
  const windows = [], opened = []
  class BrowserWindow extends EventEmitter {
    constructor(options) {
      super()
      this.options = options; this.loaded = []; this.shown = 0; this.destroyed = false
      this.webContents = Object.assign(new EventEmitter(), {
        session: { setPermissionRequestHandler: handler => { this.request = handler }, setPermissionCheckHandler: handler => { this.check = handler } },
        setWindowOpenHandler: handler => { this.open = handler },
      })
      windows.push(this)
    }
    async loadFile(path) { this.loaded.push(path); const error = fail || this.loaded.length > 1 && failReload; if (error) throw error }
    show() { this.shown++ }
    destroy() { this.destroyed = true; this.emit('closed') }
  }
  return { windows, opened, show: createLicenseWindow({ BrowserWindow, directory, openExternal: async url => { opened.push(url) } }).show }
}

test('只认声明页和运行环境许可（Electron 版两份、Swift 版的 Node），别的本机文件一律不是声明页', () => {
  for (const name of ['index.html', 'index.html#license-1', 'LICENSES.chromium.html', 'LICENSE.electron.txt', 'LICENSE.node.txt']) {
    assert.equal(noticePage(page(name), directory), true, name)
  }
  for (const value of [page('packages.json'), page('../app.asar'), page('index.html?x=1'), page('sub/index.html'), 'file:///etc/passwd', 'file:///index.html', 'https://example.test/index.html', page('index.html').replace('file://', 'https://example.test'), 'data:text/html,x', 'javascript:alert(1)', 'not a url', '']) assert.equal(noticePage(value, directory), false, value)
})

test('窗口不运行脚本、没有预加载、不给权限；打不开新窗口', async () => {
  const f = fixture(); await f.show()
  const [window] = f.windows, preferences = window.options.webPreferences
  assert.deepEqual([preferences.javascript, preferences.nodeIntegration, preferences.contextIsolation, preferences.sandbox, preferences.webviewTag, preferences.preload], [false, false, true, true, false, undefined])
  let granted; window.request(null, 'clipboard-read', value => { granted = value })
  assert.equal(granted, false); assert.equal(window.check(), false)
  assert.deepEqual(window.open({ url: 'https://example.test/' }), { action: 'deny' })
  assert.deepEqual(window.open({ url: 'file:///etc/passwd' }), { action: 'deny' })
  assert.deepEqual(f.opened, ['https://example.test/'])
  assert.deepEqual(window.loaded, [`${directory}/index.html`]); assert.equal(window.shown, 1)
})

test('网页链接交给浏览器，本机其他文件拦住；声明目录里的许可可以在窗口里看', async () => {
  const f = fixture(); await f.show()
  const go = url => { let prevented = false; f.windows[0].webContents.emit('will-navigate', { preventDefault: () => { prevented = true } }, url); return prevented }
  assert.equal(go(page('LICENSES.chromium.html')), false)
  assert.equal(go('https://github.com/example'), true)
  assert.equal(go('file:///etc/passwd'), true)
  assert.equal(go('javascript:alert(1)'), true)
  assert.deepEqual(f.opened, ['https://github.com/example'])
})

test('已经打开就复用并回到声明首页；关掉后再开是新窗口', async () => {
  const f = fixture(); await f.show(); await f.show()
  assert.equal(f.windows.length, 1); assert.equal(f.windows[0].loaded.length, 2); assert.equal(f.windows[0].shown, 2)
  f.windows[0].emit('closed'); await f.show()
  assert.equal(f.windows.length, 2)
})

test('声明读不出来时给出提示，不留空窗口，下次还能再开', async () => {
  const f = fixture({ fail: Object.assign(new Error('ERR_FILE_NOT_FOUND'), { errno: -6 }) })
  await assert.rejects(f.show(), /第三方许可声明打不开/)
  assert.equal(f.windows[0].destroyed, true); assert.equal(f.windows[0].shown, 0)
  await assert.rejects(f.show(), /第三方许可声明打不开/)
  assert.equal(f.windows.length, 2)
})

// Electron reports the page being left as the failure of the new load (errno -3,
// no code) when the large Chromium page is still arriving.
test('还在加载 Chromium 许可时再点菜单：回到声明首页，不报错；真读不出来才提示', async () => {
  const f = fixture({ failReload: Object.assign(new Error(" (-3) loading 'file:///x/LICENSES.chromium.html'"), { errno: -3, code: '' }) })
  await f.show(); await f.show()
  assert.deepEqual(f.windows[0].loaded, [`${directory}/index.html`, `${directory}/index.html`])
  assert.equal(f.windows.length, 1); assert.equal(f.windows[0].destroyed, false); assert.equal(f.windows[0].shown, 2)
  const gone = fixture({ failReload: Object.assign(new Error('ERR_FILE_NOT_FOUND'), { errno: -6 }) })
  await gone.show(); await assert.rejects(gone.show(), /第三方许可声明打不开/)
  assert.equal(gone.windows[0].destroyed, true)
})

test('桌面菜单有声明入口，读的是应用资源目录里的声明', async () => {
  const main = await readFile(new URL('../desktop/main.mjs', import.meta.url), 'utf8')
  assert.match(main, /licenses: \(\) => licenseWindow\.show\(\)\.catch\(report\)/)
  const { menuTemplate } = await import('../desktop/menu.mjs')
  const open = { connection() {}, licenses() {} }
  const [app] = menuTemplate({ licenses: '第三方许可声明…' }, open)
  assert.ok(app.submenu.some(item => item.label === '第三方许可声明…' && item.click === open.licenses))
  assert.match(main, /join\(process\.resourcesPath, 'third-party-licenses'\)/)
})
