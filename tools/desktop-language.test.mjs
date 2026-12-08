import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readFile } from 'node:fs/promises'
import { atom, computed } from '@tldraw/state'
import { createShellLanguage, shellLanguageReleased, startingShellLanguage } from '../desktop/language.mjs'
import { createLicenseWindow } from '../desktop/license-window.mjs'
import { menuTemplate } from '../desktop/menu.mjs'
import { validateCanvasLink } from '../desktop/navigation.mjs'
import { createSkillSetup } from '../desktop/skill-setup.mjs'
import { installSkill } from '../desktop/skill-install.mjs'
import { describeDesktop, desktopError, desktopWords } from '../desktop/words.mjs'
import { languageReleased, startingLanguage, systemLanguages, tellDesktop } from '../src/new-editor/language.js'
import { hasChinese } from './check-language.mjs'

// #546 (spec #536): the desktop shell's menu, windows and dialogs, and what it tells the page about
// the Skill, follow the 界面语言 the page tells it.

async function folder(t) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'hicanvas-shell-language-')))
  t.after(() => rm(root, { recursive: true, force: true }))
  return root
}

const open = { connection() {}, licenses() {} }
const labels = language => menuTemplate(desktopWords(language).menu, open)
  .flatMap(menu => [menu.label, ...menu.submenu.filter(item => item.label).map(item => item.label)])
const roles = language => menuTemplate(desktopWords(language).menu, open).flatMap(menu => menu.submenu.map(item => item.role ?? item.type))

test('菜单在英文下全是英文，中文下除了应用名都是中文；两种语言的菜单项一样', () => {
  const english = labels('en')
  assert.ok(english.every(label => !hasChinese(label)), english.join(' / '))
  assert.ok(english.includes('Third-Party Notices…') && english.includes('AI Access…'))
  assert.equal(labels('zh-cn').filter(hasChinese).length, english.length - 1)
  assert.deepEqual(roles('en'), roles('zh-cn'))
})

test('外壳从哪种语言开始：规则和页面的一字不差，放出开关也是同一个', () => {
  assert.deepEqual([shellLanguageReleased, languageReleased], [true, true], '外壳和页面一起放出了（#548）')
  const cases = [['en', ['zh-CN']], [null, ['zh-Hant-TW', 'en']], [null, ['en-US', 'zh-CN']], ['fr', ['zh-CN']], [null, []], [undefined, undefined]]
  for (const released of [true, false]) {
    for (const [kept, system] of cases) {
      assert.equal(startingShellLanguage({ kept, system, released }), startingLanguage({ kept, system, released }), `${released} ${kept} ${system}`)
    }
  }
  assert.equal(startingShellLanguage({ kept: null, system: ['en-US', 'zh-CN'], released: true }), 'en', '只看第一个')
})

test('页面在桌面应用里按外壳给的电脑语言开始，网页版按浏览器的', () => {
  const navigator = { languages: ['en-US'] }
  assert.deepEqual(systemLanguages({ navigator, hiCanvasDesktop: { systemLanguages: ['zh-Hans-CN', 'en-US'] } }), ['zh-Hans-CN', 'en-US'])
  assert.deepEqual(systemLanguages({ navigator, hiCanvasDesktop: { systemLanguages: [] } }), ['en-US'], '外壳说不出时用页面自己的')
  assert.deepEqual(systemLanguages({ navigator }), ['en-US'])
})

test('页面告诉外壳换语言：换了才重建菜单；放出后记下来，下次打开从它开始；放出前只管这一次', async t => {
  t.mock.method(console, 'warn', () => {})
  const kept = await folder(t), unkept = await folder(t), changes = []
  const shell = createShellLanguage({ configDirectory: kept, system: ['zh-CN'], released: true, onChange: value => changes.push(value) })
  assert.equal(shell.get(), 'zh-cn')
  await shell.tell('en')
  await shell.tell('en')
  assert.deepEqual(changes, ['en'], '一样的不算换')
  assert.equal(createShellLanguage({ configDirectory: kept, system: ['zh-CN'], released: true }).get(), 'en')
  const fault = await shell.tell('fr').catch(error => error)
  assert.deepEqual([fault.code, describeDesktop(fault, 'en')], ['language', 'This step didn’t work (language).'])
  const main = await readFile(new URL('../desktop/main.mjs', import.meta.url), 'utf8')
  assert.match(main, /const relabel = \(\) => \{ installMenu\(\); licenseWindow\.relabel\(\)\.catch\(report\) \}/)
  assert.match(main, /createShellLanguage\(\{ [^}]*onChange: relabel \}\)/, '外壳换语言就重建菜单')
  const before = createShellLanguage({ configDirectory: unkept, system: ['en-US'], released: false })
  assert.equal(before.get(), 'zh-cn')
  await before.tell('en')
  assert.equal(before.get(), 'en', '开发版预览英文时外壳这一次也跟着')
  assert.equal(createShellLanguage({ configDirectory: unkept, system: ['zh-CN'], released: true }).get(), 'zh-cn', '放出前不记')
})

async function skills(t) {
  const root = await folder(t)
  const home = join(root, 'home'), bundle = join(root, 'bundle'), config = join(root, 'config'), target = join(home, 'skills')
  await Promise.all([home, bundle, config, target].map(path => mkdir(path, { recursive: true })))
  await writeFile(join(bundle, 'SKILL.md'), 'first skill')
  return { home, bundle, config, target }
}

test('Skill 的选目录框按外壳当时的语言；它说的状态每次问的时候按那时的语言说', async t => {
  const f = await skills(t), asked = []
  let language = 'en'
  const dialog = { showOpenDialog: async options => { asked.push(options); return { canceled: true, filePaths: [] } } }
  const args = { configDirectory: f.config, bundleDirectory: f.bundle, command: '/app/mcp', version: '1', home: f.home, env: {}, dialog, clipboard: {} }
  const setup = createSkillSetup({ ...args, language: () => language })
  const skipped = await setup.setup()
  assert.deepEqual([asked[0].title, asked[0].buttonLabel], ['Choose Skill Folder', 'Deploy Here'])
  assert.match(asked[0].message, /^No Skill folder could be found/)
  assert.deepEqual([skipped.status, skipped.message], ['deferred', 'Deploying was skipped. You can choose a folder here at any time.'])
  language = 'zh-cn'
  assert.equal(setup.status().message, desktopWords('zh-cn').skill.skipped)
  const refused = (() => { try { setup.copyPrompt() } catch (error) { return error } })()
  assert.match(refused.message, /先完成/, '消息照旧是中文')
  assert.equal(describeDesktop(refused, 'en'), 'Deploy the Skill before copying the setup instruction.')
})

test('改过的 Skill 要更新时问的话是英文；复制的接入指令也跟着界面语言', async t => {
  const f = await skills(t), asked = [], copied = []
  const args = { bundleDirectory: f.bundle, skillDirectory: f.target, configDirectory: f.config, version: '1', command: '/app/mcp' }
  await installSkill(args)
  await writeFile(join(f.target, 'hicanvas/SKILL.md'), 'my change')
  await writeFile(join(f.bundle, 'SKILL.md'), 'next skill')
  const dialog = { showMessageBox: async options => { asked.push(options); return { response: 1 } } }
  const clipboard = { writeText: text => { copied.push(text) } }
  const setup = createSkillSetup({ ...args, version: '2', home: f.home, env: {}, dialog, clipboard, language: () => 'en' })
  assert.equal((await setup.setup()).status, 'installed')
  assert.deepEqual([asked[0].title, asked[0].message], ['Keep the Changed Skill', 'Your hiCanvas Skill differs from the bundled version'])
  assert.deepEqual(asked[0].buttons, ['Keep My Files', 'Back Up and Update'])
  assert.match(asked[0].detail, /^Folder: .+\nChanged files: SKILL\.md\n/)
  assert.equal(setup.copyPrompt(), 'Setup instruction copied. Paste it to the AI you want to connect.')
  assert.match(copied[0], /^Connect hiCanvas to the AI host you’re working in\. First read this file on this computer in full: \//)
  assert.ok(!hasChinese(copied[0]), copied[0])
})

test('外壳的出错显示时按界面语言说，要填的值照填；消息照旧是中文；别处来的出错照原样', async () => {
  const refused = await validateCanvasLink({ url: 'https://example.com/', baseUrl: 'http://127.0.0.1:43218', workspace: 'x' }).catch(error => error)
  assert.equal(refused.message, desktopWords('zh-cn').link.unsupported)
  assert.equal(describeDesktop(refused, 'en'), 'This board address isn’t supported.')
  const unfinished = desktopError('skill.linkUnfinished', ['EACCES'])
  assert.equal(describeDesktop(unfinished, 'en'), 'The new folder is deployed, but linking the old folder didn’t finish: EACCES')
  assert.equal(describeDesktop(unfinished, 'zh-cn'), unfinished.message)
  assert.equal(describeDesktop(new Error('EPERM: operation not permitted'), 'en'), 'EPERM: operation not permitted')
  assert.equal(describeDesktop({ message: '旧句子', wording: { key: 'desktop.gone', values: [] } }, 'en'), 'This step didn’t work (error).', '表里没有的不漏中文')
})

// A window with only what the notices window touches; `fails` makes its pages not load, `at` is the
// page it shows.
function windows({ fails = false, at = () => '' } = {}) {
  const made = []
  class BrowserWindow extends EventEmitter {
    constructor(options) {
      super()
      this.options = options; this.loaded = []; this.shown = 0
      this.webContents = Object.assign(new EventEmitter(), {
        session: { setPermissionRequestHandler() {}, setPermissionCheckHandler() {} }, setWindowOpenHandler() {}, getURL: at,
      })
      made.push(this)
    }
    async loadFile(path) { this.loaded.push(path); if (fails) throw Object.assign(new Error('ERR_FILE_NOT_FOUND'), { errno: -6 }) }
    show() { this.shown++ }
    destroy() { this.emit('closed') }
  }
  return { made, BrowserWindow }
}

test('许可声明窗口按界面语言打开那一页；开着时换语言就地换页、不抢到前面；关着时不打开', async () => {
  let language = 'en', page = 'file:///app/notices/index-en.html'
  const { made, BrowserWindow } = windows({ at: () => page })
  const notices = createLicenseWindow({ BrowserWindow, directory: '/app/notices', openExternal: async () => {}, language: () => language })
  await notices.relabel()
  assert.equal(made.length, 0)
  await notices.show()
  assert.deepEqual([made[0].options.title, made[0].shown], ['Third-Party Notices', 1])
  language = 'zh-cn'
  await notices.relabel()
  assert.deepEqual(made[0].loaded, ['/app/notices/index-en.html', '/app/notices/index.html'])
  assert.equal(made[0].shown, 1, '没有抢到前面')
  page = 'file:///app/notices/LICENSES.chromium.html'
  language = 'en'
  await notices.relabel()
  assert.equal(made[0].loaded.length, 2, '看运行环境的许可时不跳回去')
  const broken = windows({ fails: true })
  const brokenNotices = createLicenseWindow({ BrowserWindow: broken.BrowserWindow, directory: '/app/notices', openExternal() {}, language: () => 'en' })
  const failed = await brokenNotices.show().catch(error => error)
  assert.equal(describeDesktop(failed, 'en'), 'The app’s third-party notices can’t be opened. Reinstall hiCanvas.')
})

test('页面换语言时告诉桌面外壳，别的状态变了不打扰它；不在桌面应用里什么都不做；外壳拒绝也不影响页面', async () => {
  const state = atom('interaction state', { language: 'zh-cn', camera: 0 }), told = []
  const language = computed('language', () => state.get().language)
  const stop = tellDesktop(() => language.get(), { hiCanvasDesktop: { setLanguage: async value => { told.push(value) } } })
  state.set({ language: 'en', camera: 0 })
  state.set({ language: 'en', camera: 1 })
  assert.deepEqual(told, ['zh-cn', 'en'], '平移视角不再告诉')
  stop()
  state.set({ language: 'zh-cn', camera: 1 })
  assert.deepEqual(told, ['zh-cn', 'en'], '停了就不再告诉')
  assert.doesNotThrow(() => tellDesktop(() => 'en', {})())
  let unhandled = 0, asked = 0
  const count = () => { unhandled++ }
  process.on('unhandledRejection', count)
  const refusing = tellDesktop(() => 'en', { hiCanvasDesktop: { setLanguage: async () => { asked++; throw new Error('not allowed') } } })
  await new Promise(resolve => setImmediate(resolve))
  process.off('unhandledRejection', count)
  refusing()
  assert.deepEqual([asked, unhandled], [1, 0])
})
