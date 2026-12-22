import '../test-sandbox.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { userInfo } from 'node:os'
import { join } from 'node:path'
import { shellBoard } from './shell-board.mjs'
import { checkUnsaved, refusableSaves } from './shell-unsaved.mjs'
import { attackServer, writeAttackFiles } from '../content-host/attack-pages.mjs'
import { desktopWords } from '../../desktop/words.mjs'

// #621: the Swift shell itself (desktop/mac), started as the person starts it and worked as they work
// it, under its control port (tools/shell-control.mjs), on a synthetic board (./shell-board.mjs); the
// shell keeps out of the person's way (its windows clear and letting clicks through, the app never the
// active one, a crash ending it quietly). What the WebKit pages of #618 cannot show: the window, the
// menu, a hicanvas: link, the page's bridge to the shell, the dialogs and panels it shows over the board,
// the addresses it hands to the browser, the board's print, and the board saved before the window closes
// or the app quits (./shell-unsaved.mjs: what happens while it cannot be).
// The keyboard, the mouse wheel and the trackpad are ./shell-input-check.mjs's.
// A slow local service, while `slow` is set: each board save held this long, and dropped when what sent
// it has gone meanwhile. A shell that quits or closes the window without waiting for the save loses it.
const SLOW_MS = 1500
let slow = false
const holdSaves = (request, response, next) => {
  if (!slow || request.method !== 'POST' || !request.url.startsWith('/api/canvas/operations')) return next()
  let gone = false
  response.once('close', () => { gone = true })
  setTimeout(() => gone ? request.socket.destroy() : next(), SLOW_MS)
}
const slowSaves = { name: 'shell-check-slow-saves', enforce: 'pre', configureServer: server => { server.middlewares.use(holdSaves) } }
const refusable = refusableSaves()
const port = Number(process.env.HICANVAS_SHELL_PORT || 43472), plugins = [slowSaves, refusable.plugin]
const it = await shellBoard({ name: 'shell-check', port, title: '合成外壳检查', plugins })
const { output, until, canvasWindow } = it, report = {}
let attack
// Where a shape's top left is drawn in the page, as the view opened (the board at 100%, its origin at the page's).
const corner = async id => (await it.drawn(id)).slice(0, 2).map(Math.round)
// The crash reports the system keeps for the person, the shell's among them were it to crash for the system.
const reports = join(userInfo().homedir, 'Library', 'Logs', 'DiagnosticReports')
const crashReports = () => { try { return readdirSync(reports).filter(name => /^hiCanvas/i.test(name)) } catch { return [] } }
// How much of a BMP (as sips writes a page) is not white: its share of pixels with a channel under 200.
function inked(bmp) {
  const start = bmp.readUInt32LE(10), width = bmp.readInt32LE(18), height = Math.abs(bmp.readInt32LE(22)), bytes = bmp.readUInt16LE(28) / 8
  const row = Math.ceil(width * bytes / 4) * 4
  let dark = 0
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = start + y * row + x * bytes
      if (bytes === 4 && bmp[at + 3] === 0) continue
      if (bmp[at] < 200 || bmp[at + 1] < 200 || bmp[at + 2] < 200) dark++
    }
  }
  return dark / (width * height)
}
try {
  // What the content pages' attacks below aim at (tools/content-host/attack-pages.mjs).
  attack = await attackServer([`${it.url}/`])
  writeAttackFiles(join(process.env.HICANVAS_CANVAS_DIR, 'assets'), it.url)
  // Opened by a hicanvas: link, as the system hands one to the app: the link's board, in a window where
  // Electron's opened (the middle of the main screen, #628), titled as the page is, drawn and running.
  let shell = await it.open()
  const opened = await canvasWindow(), [main] = await shell.screens()
  // Behind other windows WebKit would hold the page hidden and draw nothing (#630). A slow machine draws
  // little while the board is still opening (#733): half a second with ten frames has to come, not at once.
  const seen = await until(() => shell.evaluate(`let frames = 0, on = true
    const tick = () => { frames++; if (on) requestAnimationFrame(tick) }
    requestAnimationFrame(tick)
    await new Promise(resolve => setTimeout(resolve, 500))
    on = false
    return { title: document.title, visible: document.visibilityState, frames }`), now => now.frames >= 10, '页面半秒里画够 10 帧')
  report.opened = { url: opened.url, frame: opened.frame, title: opened.title, ...seen }
  // The page takes the board's own address once it has read the language asked of it (src/new-editor/opening.js).
  assert.equal(opened.url, `${it.url}/${it.board}`, '打开的不是链接里的画板')
  const [left, top, width, height] = main.frame
  assert.deepEqual(opened.frame, [left + Math.round((width - 1440) / 2), top + Math.round((height - 940) / 2), 1440, 940], '窗口没开在主屏幕正中')
  assert.equal(opened.title, seen.title, '窗口标题不是页面的标题')
  assert.match(seen.title, /^合成外壳检查/)
  assert.equal(seen.visible, 'visible')
  writeFileSync(join(output, 'opened.png'), (await shell.snapshot()).png)

  // The page's bridge to the shell, `window.hiCanvasDesktop`: the names, the
  // Skill as the shell set it up, and a frame inside the page refused. Two more, the shell's own, which
  // Electron needed not: the system's paste for the page's own 粘贴 (#635, ./shell-input-check.mjs), and
  // the page's print (#644, below).
  const bridge = await shell.evaluate(`const desktop = window.hiCanvasDesktop
    return { names: Object.keys(desktop), languages: desktop.systemLanguages, status: await desktop.skillStatus() }`)
  report.bridge = { names: bridge.names, status: bridge.status.status }
  assert.deepEqual(bridge.names, ['systemLanguages', 'skillStatus', 'chooseSkillDirectory', 'copySkillPrompt', 'setLanguage', 'paste', 'print'])
  assert.ok(bridge.languages.length && bridge.languages.every(tag => typeof tag === 'string'), '没给页面电脑的语言')
  assert.equal(bridge.status.status, 'installed')
  assert.equal(bridge.status.directory, realpathSync(it.skills))
  const refused = await shell.evaluate(`const frame = document.createElement('iframe')
    frame.srcdoc = '<p>frame</p>'
    const loaded = new Promise(resolve => { frame.onload = resolve })
    document.body.append(frame)
    await loaded
    try { await frame.contentWindow.webkit.messageHandlers.hiCanvasDesktop.postMessage({ method: 'skillStatus' }); return 'answered' }
    catch (error) { return String(error?.message ?? error) } finally { frame.remove() }`)
  assert.equal(refused, desktopWords('zh-cn').notAllowed, '页面里的框也拿到了外壳的回答')

  // The content attack suite (tools/content-host/probe.js) in the shell's own window: web, film and slides pages
  // each on an origin of its own, none reaching the board's page, its storage, a sibling, the service's
  // API or the shell's bridge, which the main frame alone is given (CanvasWindow.swift).
  const boards = await it.api('/api/conversations')
  const security = await shell.evaluate(`const { runContentSecurity } = await import('/tools/content-host/probe.js')
    const { checks, urls } = await runContentSecurity({ desktop: true, scriptUrl })
    return { failed: checks.filter(check => !check.pass).map(check => check.name), checks: checks.length, pages: urls.length }`,
  { scriptUrl: attack.url }, 'canvas', 120000)
  report.security = security
  assert.deepEqual(security.failed, [], '内容页在外壳窗口里越了界')
  assert.ok(security.checks > 40 && security.pages === 3, `内容攻击没跑全：${JSON.stringify(security)}`)
  assert.deepEqual(await it.api('/api/conversations'), boards, '内容页的攻击建了画板')

  // The menu: the listed items in the 界面语言, followed when the page tells another.
  const menus = { 'zh-cn': await shell.menu() }
  assertMenu(menus['zh-cn'], 'zh-cn')
  await shell.evaluate(`await window.hiCanvasDesktop.setLanguage('en')`)
  menus.en = await until(() => shell.menu(), menu => menu[1]?.title === desktopWords('en').menu.edit, '菜单换成英文')
  assertMenu(menus.en, 'en')
  await shell.evaluate(`await window.hiCanvasDesktop.setLanguage('zh-cn')`)
  await until(() => shell.menu(), menu => menu[1]?.title === desktopWords('zh-cn').menu.edit, '菜单换回中文')
  // Its page items do as Electron's did: half a zoom level a step (1.2 ** 0.5), back to actual size.
  const zoom = async () => (await canvasWindow()).zoom
  await shell.perform(['视图', '放大'])
  report.zoomedIn = await until(zoom, value => value !== 1, '菜单「放大」')
  assert.ok(Math.abs(report.zoomedIn - 1.2 ** 0.5) < 1e-9, `放大到了 ${report.zoomedIn}`)
  await shell.perform(['视图', '实际大小'])
  await until(zoom, value => value === 1, '菜单「实际大小」')

  // What the shell asks the person on the board's window (ShellDialogs, WebPanels): its alerts, read
  // and pressed on the port's clear window; the save and open panels, which the system draws where the
  // port cannot reach, told and answered as the check says (ControlPanels.swift); never the person's
  // folders. A file the page hands over is saved where the person said, or nowhere when they cancel.
  const saved = join(output, 'saved'), moved = join(output, 'other-skills'), skill = desktopWords('zh-cn').skill
  for (const folder of [saved, moved]) mkdirSync(folder, { recursive: true })
  const panels = () => shell.events.filter(event => event.event === 'panel')
  // Handed over by the app's own saveFile, which lets the address go a turn after the click: before
  // the shell has asked where to save, so the file must be kept by then (#623).
  const handOver = name => shell.evaluate(`const { saveFile } = await import('/src/new-editor/save-file.js')
    await saveFile(document, new Blob(['合成导出'], { type: 'text/plain' }), name)`, { name })
  const target = join(saved, '存到这里.txt')
  await shell.expectPanels({ paths: [target] })
  await handOver('导出.txt')
  await until(async () => existsSync(target) && readFileSync(target, 'utf8'), text => text === '合成导出', '页面交出的文件存到选的位置')
  report.savePanel = panels()[0]
  assert.equal(report.savePanel.kind, 'save')
  assert.equal(report.savePanel.name, '导出.txt', '存储面板里不是页面给的文件名')
  assert.match(report.savePanel.directory, /\/Downloads$/, '存储面板不是先开在「下载」')
  await handOver('不要了.txt')
  await until(async () => panels().length, count => count === 2, '第二次交出文件也问存哪')
  await new Promise(resolve => setTimeout(resolve, 500))
  assert.deepEqual(readdirSync(saved), ['存到这里.txt'], '取消了也存了文件')

  // The menu's AI 接入: the Skill's dialog, then the folder it is put in changed through the open panel.
  const skillStatus = () => shell.evaluate('return await window.hiCanvasDesktop.skillStatus()')
  const deployed = await skillStatus()
  const access = async () => {
    await shell.perform(['hiCanvas', desktopWords('zh-cn').menu.ai])
    return until(() => shell.alert(), Boolean, '「AI 接入」的对话框挂在画板窗口上')
  }
  report.access = await access()
  assert.deepEqual(report.access.texts, [skill.deployed, skill.folder(deployed.destination)])
  assert.deepEqual(report.access.buttons.toSorted(), [skill.close, skill.copy, skill.change].toSorted())
  // Electron's defaultId and cancelId are both 关闭: Escape presses it, as there (ShellDialogs).
  assert.equal(report.access.cancel, skill.close)
  await shell.pressAlert(skill.copy)
  await until(() => shell.alert(), value => value === null, '按「复制接入指令」关掉对话框')
  await until(async () => (await shell.clipboard()).text, text => text?.includes(deployed.guidePath), '接入指令放上外壳自己的剪贴板')
  await shell.expectPanels({ paths: [moved] })
  await access()
  await shell.pressAlert(skill.change)
  await until(skillStatus, status => status.directory === moved, 'Skill 换到在面板里选的目录')
  report.folderPanel = panels().at(-1)
  const { kind, title, prompt, folders, files, many, createsFolders, directory } = report.folderPanel
  assert.deepEqual({ kind, title, prompt, folders, files, many, createsFolders, directory },
    { kind: 'open', title: skill.chooseTitle, prompt: skill.chooseButton, folders: true, files: false, many: false, createsFolders: true,
      directory: realpathSync(it.skills) })
  assert.ok(existsSync(join(moved, 'hicanvas', 'SKILL.md')), '选的目录里没有部署好的 Skill')
  await access()
  await shell.pressAlert(skill.change)
  await until(async () => panels().length, count => count === 4, '再换一次目录的面板')
  assert.deepEqual(panels()[3].answer, { cancel: true })
  // Cancelled (desktop/skill-setup.mjs, #647): the Skill left where it is and still said to be deployed.
  await new Promise(resolve => setTimeout(resolve, 500))
  const kept = await skillStatus()
  assert.deepEqual([kept.status, kept.directory], ['installed', moved], '在面板里取消后 Skill 的状态变了')
  assert.ok(existsSync(join(moved, 'hicanvas', 'SKILL.md')), '取消后 Skill 不在原处了')

  // New windows: none in the app; a web address goes to the browser, told here rather than opened; any
  // other address goes nowhere (desktop/navigation.mjs externalLink).
  const windowsBefore = (await shell.windows()).length
  const handed = await shell.evaluate(`const given = ['file:///etc/hosts', 'javascript:void 0', 'https://example.com/a'].map(address => window.open(address))
    const link = Object.assign(document.createElement('a'), { href: 'http://example.org/b', target: '_blank' })
    document.body.append(link)
    link.click()
    link.remove()
    return given.map(value => value === null)`)
  assert.deepEqual(handed, [true, true, true], '页面拿到了新窗口')
  const toBrowser = () => shell.events.filter(event => event.event === 'open').map(event => event.url)
  await until(async () => toBrowser(), urls => urls.length === 2, '两个网址交给浏览器')
  await new Promise(resolve => setTimeout(resolve, 500))
  report.browser = toBrowser()
  assert.deepEqual(report.browser.toSorted(), ['http://example.org/b', 'https://example.com/a'])
  assert.equal((await shell.windows()).length, windowsBefore, '应用里多开了窗口')

  // The board's print (#644, PrintSheet.swift): ⌘P on the board hands the print port's sheet to the
  // shell, which prints it from a page of its own on the board's window. Here it is saved as a PDF in the
  // check's folder, never shown in the system's panel nor sent to a printer. As Electron's: one page,
  // upright, on the system's paper, the picture drawn on it.
  const pdf = join(output, '打印.pdf'), drawn = join(output, '打印.bmp')
  await shell.expectPanels({ paths: [pdf] })
  // The page takes the click on a later frame; a key before then finds the board still being pressed.
  await shell.click(700, 500)
  await shell.evaluate(`await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))`)
  await shell.press('p', 35, ['command'])
  await until(async () => existsSync(pdf) && statSync(pdf).size, Boolean, '⌘P 把画板打印成 PDF')
  report.print = panels().at(-1)
  const { kind: printKind, window: printWindow, panel, orientation, paper } = report.print
  assert.deepEqual({ printKind, printWindow, panel, orientation }, { printKind: 'print', printWindow: (await canvasWindow()).id, panel: true,
    orientation: 'portrait' }, '打印没在画板窗口上、不弹面板或不是竖放')
  const printed = readFileSync(pdf, 'latin1')
  report.pages = printed.match(/\/Type\s*\/Page(?![a-z])/g)?.length ?? 0
  assert.equal(report.pages, 1, `打印成了 ${report.pages} 页`)
  const box = printed.match(/\/MediaBox\s*\[\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\]/)?.slice(1).map(Number)
  assert.ok(box, 'PDF 里没有纸张大小')
  assert.deepEqual([box[2] - box[0], box[3] - box[1]].map(Math.round), paper.map(Math.round), 'PDF 的纸不是系统给的纸')
  // Not a blank page: the page drawn by the system (sips), and some of it not white.
  execFileSync('sips', ['-s', 'format', 'bmp', pdf, '--out', drawn], { stdio: 'ignore' })
  report.inked = inked(readFileSync(drawn))
  assert.ok(report.inked > 0.001 && report.inked < 0.9, `打印出来不像画板（有色的占 ${report.inked}）`)

  // A drag with the mouse on a slow service, and at once ⌘Q: the page has its go at the key and leaves it
  // to the menu, and the app ends only once the board is saved (applicationShouldTerminate).
  assert.deepEqual(await corner('shape:a'), [100, 100], '第一个方块不在打开时的位置')
  slow = true
  await shell.mouse('move', 101, 140)
  await shell.drag([[101, 140], [131, 160], [191, 200], [251, 240]])
  await it.noteScripts()
  await shell.press('q', 12, ['command'])
  report.quit = await Promise.race([shell.exited, new Promise(resolve => setTimeout(() => resolve('没有退出'), 30000))])
  assert.equal(report.quit, 0, `⌘Q 之后外壳没有好好退出：${report.quit}\n${shell.said()}`)
  // Anything the shell told besides the panels and addresses above is an error it would have shown.
  const told = () => shell.events.filter(event => !['ready', 'panel', 'open'].includes(event.event))
  report.quitEvents = told()
  assert.deepEqual(report.quitEvents, [], '退出时外壳报了错')
  slow = false
  report.savedOnQuit = await it.saved('shape:a')
  assert.deepEqual(report.savedOnQuit, [250, 200], '退出前那一下拖动没存上')

  // Opened again on the same link, the board is as it was saved. A drag of the other, slow again, and at
  // once ⌘W: the window closes only once that is saved too; the app stays, with no window.
  shell = await it.open()
  assert.deepEqual(await corner('shape:a'), [250, 200], '再次打开时第一个方块不在存下的位置')
  slow = true
  await shell.mouse('move', 401, 160)
  await shell.drag([[401, 160], [421, 200], [441, 240]])
  await it.noteScripts()
  await shell.press('w', 13, ['command'])
  await until(async () => (await shell.windows()).some(window => window.kind === 'canvas'), open => !open, '⌘W 关掉画板窗口')
  slow = false
  report.savedOnClose = await it.saved('shape:b')
  assert.deepEqual(report.savedOnClose, [440, 200], '关窗前那一下拖动没存上')
  report.closeEvents = told()
  assert.deepEqual(report.closeEvents, [], '关窗时外壳报了错')

  // And when the board cannot be saved at all (./shell-unsaved.mjs): nothing goes through until it is.
  report.unsaved = await checkUnsaved(it, refusable)
  shell = it.shell

  // A crash of the development shell in a check ends it quietly (ControlSystem.swift): 128 and the signal,
  // its line said, and no report kept or reopening asked on the person's screen. The app, with no
  // window left, ends so; its quitting is ⌘Q's above.
  const before = crashReports()
  report.crashed = await shell.crash()
  assert.ok(Number.isInteger(report.crashed) && report.crashed > 128, `外壳崩掉时不是安静地结束：${report.crashed}\n${shell.said()}`)
  assert.match(shell.said(), /crashed under the control port/)
  await new Promise(resolve => setTimeout(resolve, 2000))
  assert.deepEqual(crashReports().filter(name => !before.includes(name)), [], '外壳崩掉时系统留了崩溃报告，会在用户屏幕上问要不要重开')
} finally {
  await attack?.close()
  await it.finish()
}
console.log(JSON.stringify({ output, ...report }))

// The menu the person is to find, written out here rather than read from the shell's own template, so an
// item it loses is caught: each menu's title and its items in order, each in 简体中文 and English with the
// key that does it ('' none; null is a line between items). Full screen shows the Globe key's on macOS 26,
// the system's own for it, with ⌃⌘F kept beside it hidden.
const MENU = [
  [['hiCanvas', 'hiCanvas'], [
    ['关于 hiCanvas', 'About hiCanvas', ''], ['AI 接入…', 'AI Access…', ''], ['第三方许可声明…', 'Third-Party Notices…', ''], null,
    ['隐藏 hiCanvas', 'Hide hiCanvas', 'command+h'], ['隐藏其他应用', 'Hide Others', 'option+command+h'], ['显示全部', 'Show All', ''], null,
    ['退出 hiCanvas', 'Quit hiCanvas', 'command+q']]],
  [['编辑', 'Edit'], [
    ['撤销', 'Undo', 'command+z'], ['重做', 'Redo', 'shift+command+z'], null,
    ['剪切', 'Cut', 'command+x'], ['复制', 'Copy', 'command+c'], ['粘贴', 'Paste', 'command+v'], ['全选', 'Select All', 'command+a']]],
  [['视图', 'View'], [
    ['重新加载画板', 'Reload Board', 'command+r'], ['实际大小', 'Actual Size', 'command+0'], ['放大', 'Zoom In', 'command++'],
    ['缩小', 'Zoom Out', 'command+-'], null, ['进入全屏', 'Enter Full Screen', 'function+f']]],
  [['窗口', 'Window'], [['最小化', 'Minimize', 'command+m'], ['缩放', 'Zoom', ''], ['关闭窗口', 'Close Window', 'command+w']]],
]
// The menu as the shell shows it against that list: titles, keys and order, items the system shows on
// its own (dictation, emoji, AutoFill) only after them in the edit menu, and no item greyed.
function assertMenu(menu, language) {
  const at = language === 'en' ? 1 : 0
  const listed = MENU.map(([title, items]) => ({ label: title[at], items: items.map(item => item ? `${item[at]} [${item[2]}]` : '—') }))
  const key = item => item.key ? `${item.modifiers.join('+')}${item.modifiers.length ? '+' : ''}${item.key}` : ''
  const shown = items => items.filter(item => !item.hidden && !item.alternate)
  const system = item => ['startDictation:', 'orderFrontCharacterPalette:'].includes(item.action)
    || item.items?.every(inner => inner.action?.startsWith('_handleInsertFrom'))
  assert.deepEqual(menu.map(entry => entry.title), listed.map(entry => entry.label), `${language} 菜单栏`)
  listed.forEach((entry, index) => {
    const items = shown(menu[index].items), extra = items.slice(entry.items.length)
    const named = items.slice(0, entry.items.length).map(item => item.separator ? '—' : `${item.title} [${key(item)}]`)
    assert.deepEqual(named, entry.items, `${language}「${entry.label}」`)
    assert.ok(items.every(item => item.separator || item.enabled), `${language}「${entry.label}」有灰掉的项`)
    const added = index === 1 && extra[0]?.separator ? extra.slice(1) : extra
    assert.ok(added.every(system), `${language}「${entry.label}」多出：${JSON.stringify(added.map(item => item.title))}`)
  })
}
