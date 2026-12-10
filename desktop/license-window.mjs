import { pathToFileURL } from 'node:url'
import { join } from 'node:path'
import { externalLink } from './navigation.mjs'
import { desktopError, desktopWords } from './words.mjs'

// The notices page in each 界面语言; the packer writes one for each (tools/third-party-notices.mjs).
export const noticesPages = Object.freeze({ 'zh-cn': 'index.html', en: 'index-en.html' })
// The runtime licenses the notices link to: Electron's two, the Swift app's Node (tools/third-party-notices.mjs RUNTIMES).
const PAGES = [...Object.values(noticesPages), 'LICENSES.chromium.html', 'LICENSE.electron.txt', 'LICENSE.node.txt']

// Only the notices page and the runtime licenses it links to, nothing else on disk.
export function noticePage(value, directory) {
  let url
  try { url = new URL(value) } catch { return false }
  const base = new URL(pathToFileURL(directory).href.replace(/\/?$/, '/'))
  return url.protocol === 'file:' && !url.search && PAGES.some(name => url.pathname === base.pathname + name)
}

// Read-only window: no scripts, no preload, web links open in the browser. It shows the notices in
// the shell's 界面语言 `language()` (#546): `show` opens it or brings it to the front; `relabel`, when
// the language changes, puts the notices in the new one where it stands, without bringing it forward.
export function createLicenseWindow({ BrowserWindow, directory, openExternal, language = () => 'zh-cn' }) {
  let window
  const page = () => join(directory, noticesPages[language()] ?? noticesPages['zh-cn'])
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
    try { await opened.loadFile(page()) }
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
  // Only while it shows the notices: the runtime's own license pages are in English either way.
  async function relabel() {
    const at = window?.webContents.getURL?.() ?? ''
    if (!window || at && !Object.values(noticesPages).some(name => new URL(at).pathname.endsWith(`/${name}`))) return
    try { await window.loadFile(page()) }
    catch (error) { if (error.errno !== -3) throw desktopError('licenses.unopenable', [], { cause: error }) }
  }
  return { show, relabel }
}
