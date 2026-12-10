import '../test-sandbox.mjs'
import assert from 'node:assert/strict'
import { mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { previewCacheDir } from './native-lane.mjs'
import { openShell, shellRecord } from '../shell-control.mjs'
import { canvasDeepLink } from '../../mcp/connection.mjs'
import { workspaceIdentity } from '../../server/workspace-identity.mjs'
import { menuTemplate } from '../../desktop/menu.mjs'
import { desktopWords } from '../../desktop/words.mjs'

// #621: the Swift shell itself (desktop/mac), started as the person starts it and worked as they work
// it, under its control port (tools/shell-control.mjs). The board is a synthetic one in the test
// sandbox, served as `npm run dev` serves it on a port of its own; the shell keeps out of the person's
// way (its windows clear and letting clicks through, the app never the active one). What the WebKit
// pages of #618 cannot show: the window, the menu and its shortcuts, a hicanvas: link, the page's
// bridge to the shell, and the board saved before the window closes or the app quits.
if (process.platform !== 'darwin') throw new Error('外壳检查只在 Mac 上跑（Swift 外壳只有 Mac 版）。')
const root = fileURLToPath(new URL('../../', import.meta.url)), base = join(root, '.scratch/shell-check')
const port = Number(process.env.HICANVAS_SHELL_PORT || 43472)
// The run's own folder, emptied each time: the bundle it builds, and what it saw as it opened.
const output = join(base, process.env.HICANVAS_NATIVE_LANE ? `lane-${process.env.HICANVAS_NATIVE_LANE}` : 'run')
rmSync(output, { recursive: true, force: true })
mkdirSync(output, { recursive: true })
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
const server = await createServer({
  root, configFile: join(root, 'vite.config.js'), cacheDir: previewCacheDir(root, 'shell'), logLevel: 'warn', plugins: [slowSaves],
  server: { port, strictPort: true, hmr: false, watch: null },
})
const record = shellRecord(), loaded = new Set(), report = {}
let shell
async function until(read, done, what, ms = 30000) {
  const end = Date.now() + ms
  for (;;) {
    const value = await read().catch(error => error)
    if (!(value instanceof Error) && done(value)) return value
    if (Date.now() <= end) { await new Promise(resolve => setTimeout(resolve, 150)); continue }
    const last = value instanceof Error ? value.message : JSON.stringify(value)
    throw new Error(`等不到：${what}（最后读到 ${last}）\n${JSON.stringify(shell?.events)}\n${shell?.said() ?? ''}`)
  }
}
// The scripts the page loaded (the styles Vite serves as modules among them), for the record
// (tools/shell-control.mjs shellRecord).
const noteScripts = async () => {
  const urls = await shell.evaluate(`return performance.getEntriesByType('resource')
    .filter(entry => entry.initiatorType === 'script').map(entry => entry.name)`)
  for (const url of urls) loaded.add(url)
}
try {
  await server.listen()
  const url = `http://127.0.0.1:${port}`
  const api = async (path, method = 'GET', body) => (await fetch(url + path, {
    method, headers: { 'x-hicanvas-client': '1', 'content-type': 'application/json' }, body: body && JSON.stringify(body),
  })).json()
  const { conversation } = await api('/api/conversations/open', 'POST', { createNew: true, title: '合成外壳检查' })
  const board = `?conversation=${conversation.id}`, { revision } = await api(`/api/canvas${board}`)
  const geo = (name, x, y) => ({ type: 'create_shape', id: `shape:${name}`, shapeType: 'geo', x, y, props: { w: 100, h: 80 } })
  const drawn = await api(`/api/canvas/operations${board}`, 'POST', { expectedRevision: revision, operations: [geo('a', 100, 100), geo('b', 400, 120)] })
  assert.ok(drawn.revision, '合成画板没画上')
  const saved = async id => (shape => [Math.round(shape.x), Math.round(shape.y)])((await api(`/api/canvas${board}`)).snapshot.store[id])
  // One AI tool's Skill folder in the sandbox's home: the shell puts the Skill there as it opens, asking nothing.
  const skillHome = join(process.env.HOME, 'skill-home'), skills = join(skillHome, '.claude', 'skills')
  mkdirSync(skills, { recursive: true })
  const { HICANVAS_DESKTOP_CONFIG_DIR, HICANVAS_PROJECT_DIR, HICANVAS_CANVAS_DIR, HICANVAS_SETTINGS_DIR } = process.env
  const environment = {
    HICANVAS_DESKTOP_CONFIG_DIR, HICANVAS_PROJECT_DIR, HICANVAS_CANVAS_DIR, HICANVAS_SETTINGS_DIR, HICANVAS_URL: url, HICANVAS_SKILL_HOME: skillHome,
  }
  // In 简体中文 whatever the computer's language (#548).
  const page = `${url}/${board}&lang=zh-cn`, link = canvasDeepLink(page, workspaceIdentity(HICANVAS_CANVAS_DIR))
  const app = join(output, 'hiCanvas.app')
  const shapes = () => shell.evaluate(`return document.querySelectorAll('.hicanvas-new-editor [data-shape-id]').length`)
  // Where a shape's top left is drawn in the page, as the view opened (the board at 100%, its origin at the page's).
  const corner = id => shell.evaluate(`const r = document.querySelector('[data-shape-id="' + id + '"]').getBoundingClientRect()
    return [r.left, r.top].map(Math.round)`, { id })
  const canvasWindow = async () => (await shell.windows()).find(window => window.kind === 'canvas')

  // Opened by a hicanvas: link, as the system hands one to the app: the link's board, in a window where
  // Electron's opened (the middle of the main screen, #628), titled as the page is, drawn and running.
  shell = await openShell({ app, environment, args: [link] })
  await until(shapes, n => n === 2, '外壳按链接打开画板、画出两个形状', 60000)
  const opened = await canvasWindow(), [main] = await shell.screens()
  const seen = await shell.evaluate(`let frames = 0
    const tick = () => { frames++; requestAnimationFrame(tick) }
    requestAnimationFrame(tick)
    await new Promise(resolve => setTimeout(resolve, 500))
    return { title: document.title, visible: document.visibilityState, frames }`)
  report.opened = { url: opened.url, frame: opened.frame, title: opened.title, ...seen }
  // The page takes the board's own address once it has read the language asked of it (src/new-editor/opening.js).
  assert.equal(opened.url, `${url}/${board}`, '打开的不是链接里的画板')
  const [left, top, width, height] = main.frame
  assert.deepEqual(opened.frame, [left + Math.round((width - 1440) / 2), top + Math.round((height - 940) / 2), 1440, 940], '窗口没开在主屏幕正中')
  assert.equal(opened.title, seen.title, '窗口标题不是页面的标题')
  assert.match(seen.title, /^合成外壳检查/)
  // Behind other windows WebKit would hold the page hidden and draw nothing (#630).
  assert.equal(seen.visible, 'visible')
  assert.ok(seen.frames >= 10, `半秒只画了 ${seen.frames} 帧`)
  writeFileSync(join(output, 'opened.png'), (await shell.snapshot()).png)

  // The page's bridge to the shell, as Electron's preload gave it (desktop/preload.cjs): the names, the
  // Skill as the shell set it up, and a frame inside the page refused.
  const bridge = await shell.evaluate(`const desktop = window.hiCanvasDesktop
    return { names: Object.keys(desktop), languages: desktop.systemLanguages, status: await desktop.skillStatus() }`)
  report.bridge = { names: bridge.names, status: bridge.status.status }
  assert.deepEqual(bridge.names, ['systemLanguages', 'skillStatus', 'chooseSkillDirectory', 'copySkillPrompt', 'setLanguage'])
  assert.ok(bridge.languages.length && bridge.languages.every(tag => typeof tag === 'string'), '没给页面电脑的语言')
  assert.equal(bridge.status.status, 'installed')
  assert.equal(bridge.status.directory, realpathSync(skills))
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
  await noteScripts()
  await shell.press('q', 12, ['command'])
  report.quit = await Promise.race([shell.exited, new Promise(resolve => setTimeout(() => resolve('没有退出'), 30000))])
  assert.equal(report.quit, 0, `⌘Q 之后外壳没有好好退出：${report.quit}\n${shell.said()}`)
  report.quitEvents = shell.events.filter(event => event.event !== 'ready')
  assert.deepEqual(report.quitEvents, [], '退出时外壳报了错')
  slow = false
  report.savedOnQuit = await saved('shape:a')
  assert.deepEqual(report.savedOnQuit, [250, 200], '退出前那一下拖动没存上')

  // Opened again on the same link, the board is as it was saved. A drag of the other, slow again, and at
  // once ⌘W: the window closes only once that is saved too; the app stays, with no window.
  shell = await openShell({ app, environment, args: [link] })
  await until(shapes, n => n === 2, '再次打开画板', 60000)
  assert.deepEqual(await corner('shape:a'), [250, 200], '再次打开时第一个方块不在存下的位置')
  slow = true
  await shell.mouse('move', 401, 160)
  await shell.drag([[401, 160], [421, 200], [441, 240]])
  await noteScripts()
  await shell.press('w', 13, ['command'])
  await until(async () => (await shell.windows()).some(window => window.kind === 'canvas'), open => !open, '⌘W 关掉画板窗口')
  slow = false
  report.savedOnClose = await saved('shape:b')
  assert.deepEqual(report.savedOnClose, [440, 200], '关窗前那一下拖动没存上')
  report.closeEvents = shell.events.filter(event => event.event !== 'ready')
  assert.deepEqual(report.closeEvents, [], '关窗时外壳报了错')
  assert.equal(await shell.quit(), 0)
} finally {
  shell?.kill()
  await server.close()
  if (record) { record.write([...loaded]); await record.settled() }
  rmSync(join(output, 'hiCanvas.app'), { recursive: true, force: true })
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
