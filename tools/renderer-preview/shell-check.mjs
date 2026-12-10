import '../test-sandbox.mjs'
import assert from 'node:assert/strict'
import { readdirSync, realpathSync, writeFileSync } from 'node:fs'
import { userInfo } from 'node:os'
import { join } from 'node:path'
import { shellBoard } from './shell-board.mjs'
import { menuTemplate } from '../../desktop/menu.mjs'
import { desktopWords } from '../../desktop/words.mjs'

// #621: the Swift shell itself (desktop/mac), started as the person starts it and worked as they work
// it, under its control port (tools/shell-control.mjs), on a synthetic board (./shell-board.mjs); the
// shell keeps out of the person's way (its windows clear and letting clicks through, the app never the
// active one, a crash ending it quietly). What the WebKit pages of #618 cannot show: the window, the
// menu, a hicanvas: link, the page's bridge to the shell, and the board saved before the window closes or
// the app quits. The keyboard, the mouse wheel and the trackpad are ./shell-input-check.mjs's.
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
const it = await shellBoard({ name: 'shell-check', port: Number(process.env.HICANVAS_SHELL_PORT || 43472), title: '合成外壳检查', plugins: [slowSaves] })
const { output, until, canvasWindow } = it, report = {}
// Where a shape's top left is drawn in the page, as the view opened (the board at 100%, its origin at the page's).
const corner = async id => (await it.drawn(id)).slice(0, 2).map(Math.round)
// The crash reports the system keeps for the person, the shell's among them were it to crash for the system.
const reports = join(userInfo().homedir, 'Library', 'Logs', 'DiagnosticReports')
const crashReports = () => { try { return readdirSync(reports).filter(name => /^hiCanvas/i.test(name)) } catch { return [] } }
try {
  // Opened by a hicanvas: link, as the system hands one to the app: the link's board, in a window where
  // Electron's opened (the middle of the main screen, #628), titled as the page is, drawn and running.
  let shell = await it.open()
  const opened = await canvasWindow(), [main] = await shell.screens()
  const seen = await shell.evaluate(`let frames = 0
    const tick = () => { frames++; requestAnimationFrame(tick) }
    requestAnimationFrame(tick)
    await new Promise(resolve => setTimeout(resolve, 500))
    return { title: document.title, visible: document.visibilityState, frames }`)
  report.opened = { url: opened.url, frame: opened.frame, title: opened.title, ...seen }
  // The page takes the board's own address once it has read the language asked of it (src/new-editor/opening.js).
  assert.equal(opened.url, `${it.url}/${it.board}`, '打开的不是链接里的画板')
  const [left, top, width, height] = main.frame
  assert.deepEqual(opened.frame, [left + Math.round((width - 1440) / 2), top + Math.round((height - 940) / 2), 1440, 940], '窗口没开在主屏幕正中')
  assert.equal(opened.title, seen.title, '窗口标题不是页面的标题')
  assert.match(seen.title, /^合成外壳检查/)
  // Behind other windows WebKit would hold the page hidden and draw nothing (#630).
  assert.equal(seen.visible, 'visible')
  assert.ok(seen.frames >= 10, `半秒只画了 ${seen.frames} 帧`)
  writeFileSync(join(output, 'opened.png'), (await shell.snapshot()).png)

  // The page's bridge to the shell, as Electron's preload gave it (desktop/preload.cjs): the names, the
  // Skill as the shell set it up, and a frame inside the page refused. One more, the shell's own: the
  // system's paste for the page's own 粘贴 (#635, ./shell-input-check.mjs), which Electron needed not.
  const bridge = await shell.evaluate(`const desktop = window.hiCanvasDesktop
    return { names: Object.keys(desktop), languages: desktop.systemLanguages, status: await desktop.skillStatus() }`)
  report.bridge = { names: bridge.names, status: bridge.status.status }
  assert.deepEqual(bridge.names, ['systemLanguages', 'skillStatus', 'chooseSkillDirectory', 'copySkillPrompt', 'setLanguage', 'paste'])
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

  // The menu: Electron's template in the 界面语言, followed when the page tells another.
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
  report.quitEvents = shell.events.filter(event => event.event !== 'ready')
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
  report.closeEvents = shell.events.filter(event => event.event !== 'ready')
  assert.deepEqual(report.closeEvents, [], '关窗时外壳报了错')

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
  await it.finish()
}
console.log(JSON.stringify({ output, ...report }))

// Electron's keys for the roles the template uses. Full screen shows the Globe key's on macOS 26, the
// system's own for it, with Electron's ⌃⌘F kept beside it hidden; the system does so for both shells.
function roleKey(role) {
  const keys = { hide: 'command+h', hideOthers: 'option+command+h', quit: 'command+q', undo: 'command+z', redo: 'shift+command+z', cut: 'command+x',
    copy: 'command+c', paste: 'command+v', selectAll: 'command+a', reload: 'command+r', resetZoom: 'command+0', zoomIn: 'command++',
    zoomOut: 'command+-', togglefullscreen: 'function+f', minimize: 'command+m', close: 'command+w' }
  return keys[role] ?? ''
}
// The menu as the shell shows it against Electron's template (desktop/menu.mjs): each menu's items in
// order, titles and keys, items the system shows on its own (dictation, emoji, AutoFill) only after
// them in the edit menu, and no item greyed.
function assertMenu(menu, language) {
  const template = menuTemplate(desktopWords(language).menu, { connection: 'connection', licenses: 'licenses' })
  const key = item => item.key ? `${item.modifiers.join('+')}${item.modifiers.length ? '+' : ''}${item.key}` : ''
  const shown = items => items.filter(item => !item.hidden && !item.alternate)
  const system = item => ['startDictation:', 'orderFrontCharacterPalette:'].includes(item.action)
    || item.items?.every(inner => inner.action?.startsWith('_handleInsertFrom'))
  assert.deepEqual(menu.map(entry => entry.title), template.map(entry => entry.label), `${language} 菜单栏`)
  template.forEach((entry, index) => {
    const items = shown(menu[index].items), extra = items.slice(entry.submenu.length)
    const expected = entry.submenu.map(item => item.type === 'separator' ? '—' : `${item.label} [${roleKey(item.role)}]`)
    const named = items.slice(0, entry.submenu.length).map(item => item.separator ? '—' : `${item.title} [${key(item)}]`)
    assert.deepEqual(named, expected, `${language}「${entry.label}」`)
    assert.ok(items.every(item => item.separator || item.enabled), `${language}「${entry.label}」有灰掉的项`)
    const added = index === 1 && extra[0]?.separator ? extra.slice(1) : extra
    assert.ok(added.every(system), `${language}「${entry.label}」多出：${JSON.stringify(added.map(item => item.title))}`)
  })
}
