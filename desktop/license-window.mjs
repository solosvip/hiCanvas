import { pathToFileURL } from 'node:url'
import { join } from 'node:path'
import { externalLink } from './navigation.mjs'

const PAGES = ['index.html', 'LICENSES.chromium.html', 'LICENSE.electron.txt']

// Only the notices page and the runtime licenses it links to, nothing else on disk.
export function noticePage(value, directory) {
  let url
  try { url = new URL(value) } catch { return false }
  const base = new URL(pathToFileURL(directory).href.replace(/\/?$/, '/'))
  return url.protocol === 'file:' && !url.search && PAGES.some(name => url.pathname === base.pathname + name)
}

// Read-only window: no scripts, no preload, web links open in the browser.
export function createLicenseWindow({ BrowserWindow, directory, openExternal }) {
  let window
  const create = () => {
    const opened = new BrowserWindow({ width: 900, height: 720, minWidth: 480, minHeight: 360, title: '第三方许可声明', show: false, webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, webviewTag: false, javascript: false, partition: 'license-notices' } })
    const contents = opened.webContents
    contents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
    contents.session.setPermissionCheckHandler(() => false)
    const external = url => { if (externalLink(url)) Promise.resolve(openExternal(url)).catch(() => {}) }
    contents.setWindowOpenHandler(({ url }) => { external(url); return { action: 'deny' } })
    contents.on('will-navigate', (event, url) => { if (!noticePage(url, directory)) { event.preventDefault(); external(url) } })
    opened.on('closed', () => { if (window === opened) window = undefined })
    return opened
  }
  return async () => {
    const opened = window ||= create()
    try { await opened.loadFile(join(directory, 'index.html')) }
    catch (error) {
      // Leaving a page that is still loading reports that page as aborted; the
      // notices load regardless.
      if (error.errno !== -3) {
        opened.destroy()
        throw new Error('应用里的第三方许可声明打不开，请重新安装 hiCanvas。', { cause: error })
      }
    }
    if (window === opened) opened.show()
    return opened
  }
}
