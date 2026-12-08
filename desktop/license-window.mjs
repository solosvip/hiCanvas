import { pathToFileURL } from 'node:url'
import { join } from 'node:path'
import { externalLink } from './navigation.mjs'
import { desktopError, desktopWords } from './words.mjs'

const PAGES = ['index.html', 'index-en.html', 'LICENSES.chromium.html', 'LICENSE.electron.txt']
// The notices page in the 界面语言: the packer writes it in both (tools/third-party-notices.mjs).
export const noticesPageFor = language => language === 'en' ? 'index-en.html' : 'index.html'

// Only the notices page and the runtime licenses it links to, nothing else on disk.
export function noticePage(value, directory) {
  let url
  try { url = new URL(value) } catch { return false }
  const base = new URL(pathToFileURL(directory).href.replace(/\/?$/, '/'))
  return url.protocol === 'file:' && !url.search && PAGES.some(name => url.pathname === base.pathname + name)
}

// Read-only window: no scripts, no preload, web links open in the browser. It shows the notices in
// the shell's 界面语言 `language()`, and again in a new one while it is open (`relabel`, #546).
export function createLicenseWindow({ BrowserWindow, directory, openExternal, language = () => 'zh-cn' }) {
  let window
  const create = () => {
    const webPreferences = { nodeIntegration: false, contextIsolation: true, sandbox: true, webviewTag: false, javascript: false, partition: 'license-notices' }
    const title = desktopWords(language()).licenses.title
    const opened = new BrowserWindow({ width: 900, height: 720, minWidth: 480, minHeight: 360, title, show: false, webPreferences })
    const contents = opened.webContents
    contents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
    contents.session.setPermissionCheckHandler(() => false)
    const external = url => { if (externalLink(url)) Promise.resolve(openExternal(url)).catch(() => {}) }
    contents.setWindowOpenHandler(({ url }) => { external(url); return { action: 'deny' } })
    contents.on('will-navigate', (event, url) => { if (!noticePage(url, directory)) { event.preventDefault(); external(url) } })
    opened.on('closed', () => { if (window === opened) window = undefined })
    return opened
  }
  async function show() {
    const opened = window ||= create()
    try { await opened.loadFile(join(directory, noticesPageFor(language()))) }
    catch (error) {
      // Leaving a page that is still loading reports that page as aborted; the
      // notices load regardless.
      if (error.errno !== -3) {
        opened.destroy()
        throw desktopError('licenses.unopenable', [], { cause: error })
      }
    }
    if (window === opened) opened.show()
    return opened
  }
  return Object.assign(show, { relabel: () => window ? show() : Promise.resolve(undefined) })
}
