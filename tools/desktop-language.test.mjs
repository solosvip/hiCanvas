import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { atom } from '@tldraw/state'
import { createShellLanguage, shellLanguageReleased, startingShellLanguage } from '../desktop/language.mjs'
import { createLicenseWindow } from '../desktop/license-window.mjs'
import { menuTemplate } from '../desktop/menu.mjs'
import { validateCanvasLink } from '../desktop/navigation.mjs'
import { createSkillSetup } from '../desktop/skill-setup.mjs'
import { installSkill } from '../desktop/skill-install.mjs'
import { describeDesktop, desktopError, desktopWords } from '../desktop/words.mjs'
import { languageReleased, tellDesktop } from '../src/new-editor/language.js'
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

test('外壳从哪种语言开始：页面说过的照用，没说过按电脑的第一个语言；放出前是简体中文，和页面一起放出', () => {
  assert.equal(shellLanguageReleased, languageReleased, '外壳和页面的放出开关是同一个（#548 一起打开）')
  const start = (kept, system) => startingShellLanguage({ kept, system, released: true })
  assert.equal(start('en', ['zh-CN']), 'en')
  assert.equal(start(null, ['zh-Hant-TW', 'en']), 'zh-cn')
  assert.equal(start(null, ['en-US', 'zh-CN']), 'en', '只看第一个')
  assert.equal(start('fr', ['zh-CN']), 'zh-cn', '不认的记录按电脑')
  assert.equal(start(null, []), 'en')
  assert.equal(startingShellLanguage({ kept: 'en', system: ['en-US'], released: false }), 'zh-cn')
})

test('页面告诉外壳换语言：放出后记下来，下次打开从它开始；放出前只管这一次', async t => {
  const kept = await folder(t), unkept = await folder(t)
  const shell = createShellLanguage({ configDirectory: kept, system: ['zh-CN'], released: true })
  assert.equal(shell.get(), 'zh-cn')
  assert.equal(await shell.tell('en'), true)
  assert.equal(await shell.tell('en'), false, '一样的不算换')
  assert.equal(createShellLanguage({ configDirectory: kept, system: ['zh-CN'], released: true }).get(), 'en')
  await assert.rejects(shell.tell('fr'), TypeError)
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
  assert.match(copied[0], /^Connect hiCanvas to the AI host you're working in\. First read this file on this computer in full: \//)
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
})

// A window with only what the notices window touches; `fails` makes its pages not load.
function windows(fails) {
  const made = []
  class BrowserWindow extends EventEmitter {
    constructor(options) {
      super()
      this.options = options; this.loaded = []
      this.webContents = Object.assign(new EventEmitter(), {
        session: { setPermissionRequestHandler() {}, setPermissionCheckHandler() {} }, setWindowOpenHandler() {},
      })
      made.push(this)
    }
    async loadFile(path) { this.loaded.push(path); if (fails) throw Object.assign(new Error('ERR_FILE_NOT_FOUND'), { errno: -6 }) }
    show() {}
    destroy() { this.emit('closed') }
  }
  return { made, BrowserWindow }
}

test('许可声明窗口按界面语言打开那一页，开着时换语言就换页；关着时不打开', async () => {
  const { made, BrowserWindow } = windows()
  let language = 'en'
  const show = createLicenseWindow({ BrowserWindow, directory: '/app/notices', openExternal: async () => {}, language: () => language })
  await show.relabel()
  assert.equal(made.length, 0)
  await show()
  assert.equal(made[0].options.title, 'Third-Party Notices')
  language = 'zh-cn'
  await show.relabel()
  assert.deepEqual(made[0].loaded, ['/app/notices/index-en.html', '/app/notices/index.html'])
  const broken = windows(true)
  const showBroken = createLicenseWindow({ BrowserWindow: broken.BrowserWindow, directory: '/app/notices', openExternal: async () => {}, language: () => 'en' })
  const failed = await showBroken().catch(error => error)
  assert.equal(describeDesktop(failed, 'en'), 'The app’s third-party notices can’t be opened. Reinstall hiCanvas.')
})

test('页面换语言时告诉桌面外壳；不在桌面应用里什么都不做；外壳没答应也不影响页面', async () => {
  const state = atom('interaction state', { language: 'zh-cn' }), told = []
  const stop = tellDesktop({ state }, { hiCanvasDesktop: { setLanguage: async value => { told.push(value) } } })
  state.set({ language: 'en' })
  assert.deepEqual(told, ['zh-cn', 'en'])
  stop()
  state.set({ language: 'zh-cn' })
  assert.deepEqual(told, ['zh-cn', 'en'], '停了就不再告诉')
  assert.doesNotThrow(() => tellDesktop({ state }, {})())
  const refusing = tellDesktop({ state }, { hiCanvasDesktop: { setLanguage: async () => { throw new Error('not allowed') } } })
  await new Promise(resolve => setImmediate(resolve))
  refusing()
})
