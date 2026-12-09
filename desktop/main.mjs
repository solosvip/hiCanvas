import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { createSkillSetup } from './skill-setup.mjs'
import { createLicenseWindow } from './license-window.mjs'
import { createShellLanguage } from './language.mjs'
import { menuTemplate } from './menu.mjs'
import { describeDesktop, desktopError, desktopWords } from './words.mjs'
import { app, BrowserWindow, Menu, dialog, shell, ipcMain, clipboard } from 'electron'
import { ensureService } from '../mcp/startup.mjs'
import { loadConnection, connectionEnv, desktopConfigDir, parseDeepLink } from '../mcp/connection.mjs'
import { navigateCanvas, saveBeforeLeaving } from './window-navigation.mjs'
import { allowedNavigation, externalLink, validateCanvasLink } from './navigation.mjs'

app.setName('hiCanvas')
app.setPath('userData', desktopConfigDir())
// The shell's 界面语言 (#546): what the page last told it, else the computer's (language.mjs). A
// change builds the menu again and puts an open notices window in it.
const systemLanguages = app.getPreferredSystemLanguages()
const relabel = () => { installMenu(); licenseWindow.relabel().catch(report) }
const language = createShellLanguage({ configDirectory: app.getPath('userData'), system: systemLanguages, onChange: relabel })
const words = () => desktopWords(language.get())
if (process.env.HICANVAS_DESKTOP_DEBUG_PORT) app.commandLine.appendSwitch('remote-debugging-port', process.env.HICANVAS_DESKTOP_DEBUG_PORT)
app.commandLine.appendSwitch('remote-debugging-address', '127.0.0.1')
const locked = app.requestSingleInstanceLock()
if (!locked) app.quit()
let window
let connection
// Which editor the window's page shows, as it last said (#584): the menu offers the other.
let editor = null
let skillSetup
const licenses = { BrowserWindow, directory: join(process.resourcesPath, 'third-party-licenses'), openExternal: url => shell.openExternal(url) }
const licenseWindow = createLicenseWindow({ ...licenses, language: language.get })
let quitting = false
let pendingLink
let opening = Promise.resolve()
const report = error => dialog.showErrorBox(words().cannotOpen, describeDesktop(error, language.get()))
function queueLink(value) {
  pendingLink = value
  if (app.isReady() && connection) opening = opening.then(() => showCanvas(value)).catch(report)
}
app.on('open-url', (event, url) => { event.preventDefault(); queueLink(url) })
app.on('second-instance', (_event, argv) => {
  const link = argv.find(value => value.startsWith('hicanvas:'))
  if (link) queueLink(link)
  else if (window) { window.showInactive(); if (window.isMinimized()) window.restore() }
  else opening = opening.then(() => showCanvas()).catch(report)
})
// Built again when the 界面语言 changes.
function installMenu() {
  const open = { connection: () => skillSetup.showConnection().catch(report), licenses: () => licenseWindow.show().catch(report), switchEditor }
  Menu.setApplicationMenu(Menu.buildFromTemplate(menuTemplate(words().menu, open, editor)))
}
// The page saves the board first and refuses when it cannot (src/new-editor/switch.js); then it loads again,
// and an answer cut off by that is not a refusal.
function switchEditor() {
  const page = window?.webContents
  if (!page) return
  let left = false
  const leaving = () => { left = true }
  page.once('did-start-loading', leaving)
  page.executeJavaScript("typeof window.hiCanvasSwitchEditor === 'function' ? window.hiCanvasSwitchEditor() : undefined")
    .catch(error => { if (!left) dialog.showErrorBox(words().cannotSwitch, describeDesktop(error, language.get())) })
    .finally(() => page.removeListener('did-start-loading', leaving))
}
async function showCanvas(link) {
  let url = connection.baseUrl + '/'
  if (link) url = await validateCanvasLink(parseDeepLink(link))
  // 后台是另一版时请它做完手上的生图后退出，换成这一版的（#601）。
  else await ensureService(connection.baseUrl, { ...connection, appRoot: app.getAppPath(), version: app.getVersion(), replace: 'different' })
  if (!window) {
    const preload = fileURLToPath(new URL('./preload.cjs', import.meta.url))
    // The computer's preferred languages for the page, which its own list may not show (#546).
    const additionalArguments = [`--hicanvas-system-languages=${JSON.stringify(systemLanguages)}`]
    const webPreferences = { preload, nodeIntegration: false, contextIsolation: true, sandbox: true, webviewTag: false, additionalArguments }
    window = new BrowserWindow({ width: 1440, height: 940, minWidth: 640, minHeight: 480, title: 'hiCanvas', show: false, webPreferences })
    const contents = window.webContents
    contents.session.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false))
    contents.session.setPermissionCheckHandler(() => false)
    contents.setWindowOpenHandler(({ url }) => {
      if (externalLink(url)) shell.openExternal(url).catch(() => {})
      return { action: 'deny' }
    })
    contents.on('will-navigate', (event, target) => { if (!allowedNavigation(target, new URL(contents.getURL()).origin)) event.preventDefault() })
    contents.on('will-attach-webview', event => event.preventDefault())
    let savedForClose = false
    let closing = false
    window.on('close', event => {
      if (savedForClose) return
      event.preventDefault()
      if (closing) return
      closing = true
      saveBeforeLeaving(contents).then(() => { savedForClose = true; if (quitting) app.quit(); else window?.close() }).catch(error => { closing = false; quitting = false; report(error) })
    })
    window.on('closed', () => { window = null })
    window.once('ready-to-show', () => window?.showInactive())
  }
  await navigateCanvas(window.webContents, url)
  window.showInactive()
}
if (locked) app.whenReady().then(async () => {
  connection = loadConnection()
  Object.assign(process.env, connectionEnv(connection))
  skillSetup = createSkillSetup({
    configDirectory: app.getPath('userData'), bundleDirectory: join(app.getAppPath(), 'skills/hicanvas'), command: join(process.resourcesPath, 'hicanvas-mcp'),
    version: app.getVersion(), home: process.env.HICANVAS_SKILL_HOME, env: process.env.HICANVAS_SKILL_HOME ? {} : process.env, dialog, clipboard,
    parent: () => window, language: language.get,
  })
  const actions = {
    'skill-status': () => skillSetup.status(), 'skill-choose': () => skillSetup.setup(true), 'skill-copy': () => skillSetup.copyPrompt(),
    // The page tells the shell its 界面语言 as it changes.
    language: value => language.tell(value),
    editor: value => { editor = value === 'new' || value === 'old' ? value : null; installMenu() },
  }
  const ownPage = event => event.sender === window?.webContents && event.senderFrame === window.webContents.mainFrame
    && new URL(event.senderFrame.url).origin === new URL(connection.baseUrl).origin
  for (const [channel, action] of Object.entries(actions)) {
    ipcMain.handle(`hicanvas:${channel}`, async (event, ...values) => {
      // Only a message crosses to the page, so a failure goes as said in the shell's language.
      try {
        if (!ownPage(event)) throw desktopError('notAllowed')
        return await action(...values)
      } catch (error) { throw new Error(describeDesktop(error, language.get())) }
    })
  }
  installMenu()
  app.setAsDefaultProtocolClient('hicanvas')
  const initial = pendingLink || process.argv.find(value => value.startsWith('hicanvas:'))
  // 首次深链也只接受已运行、资料标识相符的本机服务，不按链接创建资料目录。
  opening = opening.then(() => showCanvas(initial))
  await opening
  await skillSetup.setup()
  app.on('activate', () => { if (!window) opening = opening.then(() => showCanvas()).catch(report) })
}).catch(error => { report(error); app.quit() })
app.on('before-quit', () => { quitting = true })
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
