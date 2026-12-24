import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { assertMenu } from './shell-menu.mjs'
import { attackServer, writeAttackFiles } from '../content-host/attack-pages.mjs'
import { desktopWords } from '../../desktop/words.mjs'

// What the Swift shell does for the page (./shell-check.mjs) that the WebKit pages of #618 cannot show: the menu, the
// content pages kept to themselves, the dialogs and panels it shows over the board, the addresses it hands to the
// browser, and the board's print.

// For what must not happen: a file saved, a folder changed or a window opened all the same would be so by then. It is
// counted from the panel's answer or the address handed over; each of these, wanted, was there at once after that on
// a Mac of GitHub's, within 0.1 s (#884).
const tooSoon = () => new Promise(resolve => setTimeout(resolve, 500))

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

export async function panelSteps(it) {
  const { shell, output, until, canvasWindow } = it, report = {}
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

  // The content attack suite (tools/content-host/probe.js) in the shell's own window: web, film and slides pages
  // each on an origin of its own, none reaching the board's page, its storage, a sibling, the service's
  // API or the shell's bridge, which the main frame alone is given (CanvasWindow.swift).
  const boards = await it.api('/api/conversations'), attack = await attackServer([`${it.url}/`])
  writeAttackFiles(join(process.env.HICANVAS_CANVAS_DIR, 'assets'), it.url)
  const security = await shell.evaluate(`const { runContentSecurity } = await import('/tools/content-host/probe.js')
    const { checks, urls, waits } = await runContentSecurity({ desktop: true, scriptUrl })
    return { failed: checks.filter(check => !check.pass).map(check => check.name), checks: checks.length, pages: urls.length, waits }`,
  // Longer than several of the suite's own waits (content-host/gate-wait.js), so a slow one says which it was.
  { scriptUrl: attack.url }, 'canvas', 300000).finally(() => attack.close())
  report.security = security
  console.log('内容自查各步用时（毫秒）', JSON.stringify(security.waits))
  assert.deepEqual(security.failed, [], '内容页在外壳窗口里越了界')
  assert.ok(security.checks > 40 && security.pages === 3, `内容攻击没跑全：${JSON.stringify(security)}`)
  assert.deepEqual(await it.api('/api/conversations'), boards, '内容页的攻击建了画板')

  // What the shell asks the person on the board's window (ShellDialogs, WebPanels): its alerts, read
  // and pressed on the port's clear window; the save and open panels, which the system draws where the
  // port cannot reach, told and answered as the check says (ControlPanels.swift); never the person's
  // folders. A file the page hands over is saved where the person said, or nowhere when they cancel.
  const saved = join(output, 'saved'), moved = join(output, 'other-skills'), skill = desktopWords('zh-cn').skill
  for (const folder of [saved, moved]) mkdirSync(folder, { recursive: true })
  // A panel is told on the shell's output, which can be read after the file it led to is already on disk:
  // after waiting for a file, the panel's line is waited for too (#786).
  const panels = () => it.told().filter(event => event.event === 'panel')
  // Handed over by the app's own saveFile, which lets the address go a turn after the click: before
  // the shell has asked where to save, so the file must be kept by then (#623).
  const handOver = name => shell.evaluate(`const { saveFile } = await import('/src/new-editor/save-file.js')
    await saveFile(document, new Blob(['合成导出'], { type: 'text/plain' }), name)`, { name })
  const target = join(saved, '存到这里.txt')
  await shell.expectPanels({ paths: [target] })
  await handOver('导出.txt')
  await until(async () => existsSync(target) && readFileSync(target, 'utf8'), text => text === '合成导出', '页面交出的文件存到选的位置')
  report.savePanel = await until(async () => panels()[0], Boolean, '存储面板被问到')
  assert.equal(report.savePanel.kind, 'save')
  assert.equal(report.savePanel.name, '导出.txt', '存储面板里不是页面给的文件名')
  assert.match(report.savePanel.directory, /\/Downloads$/, '存储面板不是先开在「下载」')
  await handOver('不要了.txt')
  await until(async () => panels().length, count => count === 2, '第二次交出文件也问存哪')
  await tooSoon()
  assert.deepEqual(readdirSync(saved), ['存到这里.txt'], '取消了也存了文件')

  // The menu's AI 接入: the Skill's dialog, then the folder it is put in changed through the open panel.
  const skillStatus = () => shell.evaluate('return await window.hiCanvasDesktop.skillStatus()')
  // The shell sees to the Skill once the board has opened.
  const deployed = await until(skillStatus, seen => seen.status === 'installed', '页面从外壳问到装好的 Skill')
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
  await tooSoon()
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
  const toBrowser = () => it.told().filter(event => event.event === 'open').map(event => event.url)
  await until(async () => toBrowser(), urls => urls.length === 2, '两个网址交给浏览器')
  await tooSoon()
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
  report.print = await until(async () => panels().at(-1), last => last?.kind === 'print', '打印被问到外壳')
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
  return report
}
