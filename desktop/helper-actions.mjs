import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ensureService } from '../mcp/startup.mjs'
import { connectionEnv, desktopConfigDir, loadConnection, parseDeepLink } from '../mcp/connection.mjs'
import { createShellLanguage } from './language.mjs'
import { noticePage, noticesPages } from './license-window.mjs'
import { menuTemplate } from './menu.mjs'
import { createSkillSetup } from './skill-setup.mjs'
import { allowedNavigation, externalLink, validateCanvasLink } from './navigation.mjs'
import { describeDesktop, desktopFault, desktopWords } from './words.mjs'

// What the Swift shell asks its Node helper (ADR 0025, #617): the business the Electron shell did in
// its main process (main.mjs), on the same modules, so that only the system's side is in Swift.
// `appRoot` is where the app's files are (the repository while developing, the app's copy when
// packed); `env` the environment the shell was started with; `tell(event, values)` tells the shell
// something of the helper's own accord (its words, each time the 界面语言 changes); `ask(method,
// params)` asks the shell (#619). `requests` are what the shell may ask; `describe` says a failure
// in the 界面语言.
export function createShellActions({ appRoot, env = process.env, service = ensureService, tell = () => {}, ask = async () => null }) {
  let connection, language, licenses, skill
  // What the Skill's setup (skill-setup.mjs) shows and copies is the shell's to do: its dialogs (on
  // the board's window while it is open, as Electron's on their parent) and the clipboard. A copy is
  // done before the answer that says it is.
  let copying = Promise.resolve()
  const dialog = {
    showMessageBox: (...args) => ask('dialog.message', args.at(-1)),
    showOpenDialog: (...args) => ask('dialog.folder', args.at(-1)),
  }
  const clipboard = { writeText: text => { copying = ask('clipboard', { text }) } }
  const copied = async value => {
    const result = await value
    await copying
    return result
  }
  const version = JSON.parse(readFileSync(join(appRoot, 'package.json'), 'utf8')).version
  const started = () => {
    if (!connection) throw desktopFault('helper', 'The shell asked before start.')
    return connection
  }
  // What the shell shows in its own windows, in the 界面语言 now: its menu is the Electron shell's,
  // its items' own commands named by their `click` (the shell has them).
  const shellWords = () => {
    const words = desktopWords(language.get())
    return {
      language: language.get(), cannotOpen: words.cannotOpen, licensesTitle: words.licenses.title, licensesUnopenable: words.licenses.unopenable,
      helperFault: words.fault('helper'), notAllowed: words.notAllowed, dialog: words.dialog,
      menu: menuTemplate(words.menu, { connection: 'connection', licenses: 'licenses' }),
    }
  }
  const requests = {
    // Once, as the shell opens: the computer's preferred languages (for the 界面语言 the page has not
    // told yet) and, when the shell runs from a packed app, its resources folder.
    start({ systemLanguages = [], resourcesPath = null }) {
      if (connection) throw desktopFault('helper', 'The shell started twice.')
      const configDirectory = desktopConfigDir(env)
      const system = Array.isArray(systemLanguages) ? systemLanguages.filter(tag => typeof tag === 'string') : []
      language = createShellLanguage({ configDirectory, system, onChange: () => tell('words', { words: shellWords() }) })
      connection = loadConnection(env)
      // What the helper starts (the background service) works on the same board folders.
      Object.assign(env, connectionEnv(connection))
      if (typeof resourcesPath !== 'string') resourcesPath = null
      const directory = resourcesPath ? join(resourcesPath, 'third-party-licenses') : join(appRoot, 'build', 'third-party-licenses')
      licenses = { directory, pages: { ...noticesPages } }
      // The Skill as the Electron shell set it up (main.mjs): HICANVAS_SKILL_HOME, when given, in place
      // of the person's home and their AI tools' own folders. It names the packed app's MCP launcher
      // (#620), else this repository's.
      const home = env.HICANVAS_SKILL_HOME || undefined
      skill = createSkillSetup({
        configDirectory, bundleDirectory: join(appRoot, 'skills', 'hicanvas'), version, dialog, clipboard, language: language.get, home,
        env: home ? {} : env, command: resourcesPath ? join(resourcesPath, 'hicanvas-mcp') : join(appRoot, 'bin', 'hicanvas-mcp.mjs'),
      })
      return { configDirectory, baseUrl: connection.baseUrl, version, licenses, words: shellWords() }
    },
    // Where the window goes: a hicanvas: link's board, checked against the service it names (only one
    // already running for these board folders); else the board's home on this app's own service,
    // started first, or put in place of another version's (#601).
    async canvas({ link }) {
      const { baseUrl } = started()
      if (link != null) return { url: await validateCanvasLink(parseDeepLink(String(link))) }
      await service(baseUrl, { ...connection, appRoot, version, replace: 'different' })
      return { url: `${baseUrl}/` }
    },
    // What the rules say of an address the shell's windows are asked to go to: the board's window
    // only within the board's service from the page at `origin`; the notices' window only to the
    // notices' own files; and whether it is a web address, for the browser.
    navigation({ url, origin }) {
      started()
      const value = String(url)
      return { canvas: origin != null && allowedNavigation(value, new URL(String(origin)).origin), notice: noticePage(value, licenses.directory),
        external: externalLink(value) }
    },
    words() {
      started()
      return shellWords()
    },
    // The page's 界面语言, as it tells the shell (#619 brings the page's word here): the shell's words
    // follow, told as an event.
    async language({ value }) {
      started()
      await language.tell(value)
    },
    // The Skill (H38–H41): set up once the first board has opened (found and put in place, or the
    // person asked where); for the page's AI 接入, its state, a folder chosen again and the
    // instruction copied; the menu's AI 接入 dialog.
    'skill.setup': () => { started(); return skill.setup() },
    'skill.status': () => { started(); return skill.status() },
    'skill.choose': () => { started(); return skill.setup(true) },
    'skill.copy': () => { started(); return copied(skill.copyPrompt()) },
    'skill.connection': () => { started(); return copied(skill.showConnection()) },
  }
  return { requests, describe: error => describeDesktop(error, language?.get() ?? 'zh-cn') }
}
