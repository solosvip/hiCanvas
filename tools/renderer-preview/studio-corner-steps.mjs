// The parts of the studio interface's check (./studio-check.mjs) for its top left (#947): the menu under the mark, the
// board's name, the other boards, and the windows these open. Each on a board of its own (./host-window.mjs); the other
// boards, the models and the pictures it needs are made up here. No image service is ever asked.
import assert from 'node:assert/strict'
import { mkdir, readFile, utimes, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { hands } from './studio-hands.mjs'

const mark = '[data-testid="main-menu.button"]', list = '[data-testid="studio.boards"]', cover = '.hicanvas-new-editor-cover'
const windowRows = ['所有画板', '新建画板', '图片结果库', '模型设置', '编辑', '查看', '外观', '偏好设置', '键盘快捷键']

// What is pressed by its name, as it is read out or written on it, within `scope`: once it stands still.
function words(it) {
  const { settle, steady, until, run, page } = it
  const named = (scope, name) => `[...document.querySelectorAll(${JSON.stringify(scope)})]
    .flatMap(e => [...e.querySelectorAll('button, input, [role^="menuitem"], [role="tab"], [role="switch"], [role="radio"]')])
    .find(e => (e.getAttribute('aria-label') ?? (e.querySelector('.ui-menu-label')?.firstChild ?? e).textContent).trim() === ${JSON.stringify(name)})`
  const point = (scope, name) => run(`(e => { if (!e || e.disabled || e.hasAttribute('data-disabled')) return null
    const r = e.getBoundingClientRect(); return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)] })(${named(scope, name)})`)
  const aim = async (scope, name) => {
    await until(() => point(scope, name), Boolean, `${name} 能按`)
    return steady(() => point(scope, name), `${name} 停稳`)
  }
  const press = async (scope, name) => {
    it.press(await aim(scope, name))
    await settle()
  }
  // A press that opens another board: nothing is asked of the page while it goes, only where it has come to.
  const go = async (scope, name, there) => {
    const at = await aim(scope, name), arrived = it.playwright.waitForURL(address => there(address.searchParams.get('conversation')))
    it.press(at)
    await arrived
  }
  const has = (scope, name, attribute) => run(`(e => e?.getAttribute(${JSON.stringify(attribute)}) ?? null)(${named(scope, name)})`)
  const read = selector => run(`document.querySelector(${JSON.stringify(selector)})?.textContent.trim() ?? null`)
  const type = async text => {
    page.insertText(text)
    await settle()
  }
  return { press, go, has, read, type }
}

const focused = it => it.run(`(e => e?.getAttribute('data-testid') ?? e?.getAttribute('aria-label') ?? e?.className ?? null)(document.activeElement)`)
const windowNow = it => it.run(`document.querySelector('.ui-dialog .ui-dialog-title')?.textContent ?? null`)
// The board has the keys: one of them takes a tool.
async function boardHears(it) {
  const { key, taken } = hands(it)
  key('h')
  await taken('hand')
  key('v')
  await taken('select')
}
async function another(it, title, operations = []) {
  const { conversation: { id } } = await (await it.ask('/api/conversations/open', 'POST', { createNew: true, title })).json()
  const { revision } = await (await it.ask(`/api/canvas?conversation=${id}`)).json()
  if (operations.length) await it.ask(`/api/canvas/operations?conversation=${id}`, 'POST', { expectedRevision: revision, operations })
  return id
}
const titleOf = async (it, id) => (await (await it.ask('/api/conversations')).json()).conversations.find(one => one.id === id)?.title ?? null
const opened = (it, id, count) => it.until(() => it.run(`[new URL(location.href).searchParams.get('conversation'),
  document.querySelectorAll('${cover}').length, document.querySelectorAll('.hicanvas-new-editor [data-shape-id]').length]`),
([at, covered, drawn]) => at === id && !covered && drawn === count, `打开画板 ${id}`)

// The board's name written anew in its place, and every row of the menu under the mark.
async function menuPart(it, report) {
  await it.load()
  const { key, there, attribute, shapes, taken } = hands(it), { press, has, read, type } = words(it)
  const field = '.st-title-input', name = () => read('.st-title')
  const left = selector => it.run(`(e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e)
    return r.left + parseFloat(s.borderLeftWidth) + parseFloat(s.paddingLeft) })(document.querySelector('${selector}'))`)
  await it.until(name, value => value === '合成宿主检查', '名字')
  const written = await left('.st-title')
  await press('.st-top', '改画板名字')
  await there(field)
  assert.equal(await left(field), written, '改名时字还在原来的地方')
  await type('没写完')
  key('Escape')
  await there(field, 0)
  assert.equal(await name(), '合成宿主检查', 'Esc 不改')
  await boardHears(it)
  await press('.st-top', '改画板名字')
  await type('二十四节气')
  key('Return')
  await it.until(() => titleOf(it, it.board), value => value === '二十四节气', '新名字存下')
  // The service has it first; the page takes it up a moment after.
  await it.until(async () => [await name(), await it.run('document.title')].join(), value => value === '二十四节气,二十四节气 · hiCanvas', '页面换上新名字')
  await boardHears(it)

  const rows = () => it.run(`[...document.querySelectorAll('.ui-menu .ui-menu-label')].map(e => e.firstChild.textContent)`)
  const open = async sub => {
    await press('.st-top', 'hiCanvas 菜单')
    await there('.ui-menu')
    if (!sub) return
    await press('.ui-menu', sub)
    await there('.ui-menu', 2)
  }
  await open()
  assert.deepEqual(await rows(), windowRows)
  key('Escape')
  await there('.ui-menu', 0)
  const edit = async (row, count, what) => {
    await open('编辑')
    await press('.ui-menu', row)
    await there('.ui-menu', 0)
    await it.until(async () => (await shapes()).length, value => value === count, what)
  }
  await open('编辑')
  await press('.ui-menu', '全选')
  await it.until(() => it.beside('selection'), value => value?.selectedShapes?.length === 3, '全选')
  await edit('再制一份', 6, '再制一份')
  await edit('撤销', 3, '撤销')
  await edit('重做', 6, '重做')
  await edit('删除', 3, '删掉再制出来的')

  // What changes the look stays open, to be seen and turned back.
  const percent = () => attribute('[data-testid="minimap.zoom-menu-button"]', 'aria-label')
  await open('查看')
  await press('.ui-menu', '放大')
  await it.until(percent, value => value === '缩放 — 200%', '放大')
  await press('.ui-menu', '缩小')
  await it.until(percent, value => value === '缩放 — 100%', '缩小')
  for (const row of ['显示网格', '对齐时吸附', '小地图']) {
    await press('.ui-menu', row)
    await it.until(() => has('.ui-menu', row, 'aria-checked'), value => value === 'true', `${row}开着`)
  }
  await there('.st-map')
  await press('.ui-menu', '小地图')
  await there('.st-map', 0)
  await press('.ui-menu', '看全部内容')
  await there('.ui-menu', 0)
  await it.until(percent, value => value !== '缩放 — 100%', '看全部内容')
  await open('外观')
  const theme = () => attribute('.st-root', 'data-canvas-theme')
  for (const [row, value] of [['深色', 'dark'], ['浅色', 'light']]) {
    await press('.ui-menu', row)
    await it.until(theme, now => now === value, row)
    assert.equal(await has('.ui-menu', row, 'aria-checked'), 'true')
  }
  await it.picture('menu-theme')
  key('Escape')
  await there('.ui-menu', 0)

  // Shut, the menu gives the keys back to its button a moment later: let go of before that, Tab goes on from there (#976).
  await it.until(() => focused(it), value => value === 'main-menu.button', '菜单收起后焦点回到标志')

  // By the keys alone: Tab comes to the mark first; a row picked by Enter opens its window, Esc gives the board the keys.
  await it.run('document.activeElement?.blur()')
  key('Tab')
  await it.until(() => focused(it), value => value === 'main-menu.button', 'Tab 先到标志')
  key('Return')
  // Each key once the one before it has moved the focus.
  const at = name => it.until(() => it.run(`document.activeElement?.querySelector('.ui-menu-label')?.firstChild.textContent ?? null`),
    value => value === name, `走到「${name}」`)
  await at('所有画板')
  for (const name of ['新建画板', '图片结果库']) {
    key('Down')
    await at(name)
  }
  key('Return')
  await it.until(() => windowNow(it), value => value === '图片结果库', '回车打开图片结果库')
  key('Escape')
  await there('.ui-dialog', 0)
  await boardHears(it)
  key(',', ['meta'])
  await it.until(() => windowNow(it), value => value === '设置', '⌘, 打开设置')
  key('Escape')
  await there('.ui-dialog', 0)
  key('/', ['meta', 'alt'])
  await it.until(() => windowNow(it), value => value === '键盘快捷键', '⌘⌥/ 打开快捷键')
  await it.picture('shortcuts')
  key('Escape')
  await there('.ui-dialog', 0)
  await taken('select')
  report.left = written
}

// The other boards: the list under the name, the window of all of them, and the switch that stays with the window. The
// list shows the five changed last, so this part has the service to itself (run-native-checks.mjs); there is one more
// board, which the service makes itself.
async function boardsPart(it, report) {
  const own = list => list.filter(([title]) => ['第一块', '第二块', '第三块', '改过的'].includes(title))
  const geo = (name, x) => ({ type: 'create_shape', id: `shape:${name}`, shapeType: 'geo', x, y: 0, props: { w: 100, h: 80 } })
  await it.ask(`/api/conversations/${it.board}`, 'PUT', { title: '第一块' })
  await it.load()
  // The boards opened from here come without the language the first one's address gave.
  await it.run(`localStorage.setItem('hicanvas:preferences', JSON.stringify({ version: 13, user: { id: 'studio-boards', locale: 'zh-cn' } }))`)
  const { key, there } = hands(it), { press, go, read, type } = words(it)
  const second = await another(it, '第二块', [geo('p', 0), geo('q', 300)])
  await press('.st-top', '换一块画板')
  await there('.st-board-row .st-look [data-type]', 5)
  const listed = own(await it.run(`[...document.querySelectorAll('.st-board-row')].map(e => [e.querySelector('.ui-menu-label').firstChild.textContent,
    e.querySelector('small').textContent, e.querySelectorAll('.st-look [data-type]').length])`))
  assert.deepEqual(listed.sort(), [['第一块', '正在看', 3], ['第二块', '刚刚', 2]])
  await it.picture('boards-list')
  await go('.ui-menu', '第二块', id => id === second)
  await opened(it, second, 2)
  await there('.st-dock')
  assert.equal(await read('.st-title'), '第二块', '换过去还是新界面')

  const third = await another(it, '第三块')
  const cards = async () => own(await it.run(`[...document.querySelectorAll('.st-board-card')]
    .map(e => [e.querySelector('.st-board-open').getAttribute('aria-label'), e.hasAttribute('data-on')])`))
  const card = title => `.st-board-card:has([aria-label="${title}"])`
  await press('.st-top', '换一块画板')
  await press('.ui-menu', '查看全部')
  await it.until(cards, value => value.length === 3, '所有画板')
  assert.deepEqual((await cards()).filter(([, on]) => on), [['第二块', true]])
  await there('.st-board-card .st-look [data-type]', 5)
  await it.picture('boards-window')
  await press(card('第一块'), '改名')
  await there('.st-board-card input')
  await type('不要')
  key('Escape')
  await there('.st-board-card input', 0)
  assert.equal(await windowNow(it), '所有画板', 'Esc 只收起正在写的名字')
  await press(card('第一块'), '改名')
  await type('改过的')
  key('Return')
  await it.until(() => titleOf(it, it.board), value => value === '改过的', '在窗口里改名')

  await press(card('第三块'), '删除')
  await it.until(() => windowNow(it), value => value === '删除「第三块」？', '删之前先问')
  assert.equal(await focused(it), '取消')
  await it.picture('boards-ask')
  key('Escape')
  await it.until(() => windowNow(it), value => value === '所有画板', 'Esc 回到所有画板')
  assert.equal(await titleOf(it, third), '第三块')
  await press(card('第三块'), '删除')
  await press('.st-small-dialog', '删除')
  await it.until(cards, value => value.length === 2, '删掉以后')
  assert.equal(await titleOf(it, third), null)
  await go('.st-all-boards', '改过的', id => id === it.board)
  await opened(it, it.board, 3)
  await press('.st-top', '换一块画板')
  await go('.ui-menu', '新建画板', id => id && ![it.board, second].includes(id))
  await it.until(() => read('.st-title'), Boolean, '新建的画板打开')
  await there('.st-dock')
  assert.equal(await it.count('.hicanvas-new-editor [data-shape-id]'), 0)
  report.made = await read('.st-title')
}

// The settings: the look, the models and their keys, the AI outside.
async function settingsPart(it, report) {
  await it.load()
  const { key, there, attribute } = hands(it), { press, has, read, type } = words(it), page = '.st-settings-page', cards = '.st-model:not(form)'
  const kept = async () => (await it.api('/api/image-models'))
  key(',', ['meta'])
  await there('.st-settings')
  assert.equal(await focused(it), 'st-settings-tab st-focus')
  await press(page, '深色')
  await it.until(() => attribute('.st-root', 'data-canvas-theme'), value => value === 'dark', '深色')
  await it.picture('settings-dark')
  await press(page, '浅色')
  await press(page, '显示网格')
  await it.until(() => has(page, '显示网格', 'aria-checked'), value => value === 'true', '显示网格')
  await it.run(`document.querySelector('[role="tab"][aria-selected="true"]').focus()`)
  key('Down')
  await it.until(() => read('[role="tab"][aria-selected="true"]'), value => value === '模型', '↓ 到模型')
  await it.until(() => read(page), value => value.includes('还没有模型'), '一个都没有')

  const write = async (name, value) => {
    await press('form.st-model', name)
    await type(value)
  }
  await press(page, '添加模型')
  await it.until(() => it.run(`document.activeElement.closest('form.st-model') && document.activeElement.matches('input')`), Boolean, '表单拿到键盘')
  assert.equal(await it.run(`document.querySelector('form.st-model [type="submit"]').disabled`), true, '没填全不能保存')
  key('Escape')
  await there('form.st-model', 0)
  assert.equal(await windowNow(it), '设置', 'Esc 只收起表单')
  const add = async ([name, address, model, secret]) => {
    await press(page, '添加模型')
    await it.until(() => it.run(`document.activeElement.matches('form.st-model input')`), Boolean, '表单拿到键盘')
    await type(name)
    for (const value of [address, model, secret]) {
      // Past the two of 接口格式, one stop for the keys, as a set of choices is.
      do {
        key('Tab')
        await it.settle()
      } while (!await it.run(`document.activeElement.matches('input')`))
      await type(value)
    }
    await press('form.st-model', '保存')
    await there('form.st-model', 0)
  }
  await add(['公司的模型', 'https://images.example.com/v1', 'image-1', 'not-a-real-key'])
  await add(['本机的模型', 'http://127.0.0.1:9/v1', 'image-2', ''])
  await there(cards, 2)
  assert.deepEqual((await kept()).models.map(one => [one.name, one.baseUrl, one.model, one.hasApiKey]), [
    ['公司的模型', 'https://images.example.com/v1', 'image-1', true], ['本机的模型', 'http://127.0.0.1:9/v1', 'image-2', false],
  ])
  assert.doesNotMatch(await it.run('document.documentElement.outerHTML'), /not-a-real-key/, '密钥不留在页面上')
  assert.equal(await it.count('.st-badge[data-tone="warn"]'), 0, '本机的不用密钥')
  const using = () => attribute('.st-model[data-on]', 'aria-label')
  for (const name of ['本机的模型', '公司的模型']) {
    if (await using() === name) continue
    await press(`.st-model[aria-label="${name}"]`, '用这个')
    await it.until(using, value => value === name, `用${name}`)
    const { models, activeModelId } = await kept()
    assert.equal(models.find(one => one.id === activeModelId).name, name)
  }
  await it.picture('settings-models')
  await press('.st-model[aria-label="本机的模型"]', '改设置')
  await it.until(() => it.run(`document.activeElement.matches('form.st-model input')`), Boolean, '改设置')
  await it.run('document.activeElement.select()')
  await type('家里的模型')
  await press('form.st-model', '保存')
  await there('.st-model[aria-label="家里的模型"]')
  await press('.st-model[aria-label="家里的模型"]', '删掉这个模型')
  await there('.st-model-foot')
  await press('.st-model[aria-label="家里的模型"] .st-model-foot', '取消')
  await there('.st-model-foot', 0)
  await press('.st-model[aria-label="家里的模型"] .st-model-head', '删掉这个模型')
  await press('.st-model[aria-label="家里的模型"] .st-model-foot', '删掉这个模型')
  await there(cards, 1)
  assert.deepEqual((await kept()).models.map(one => one.name), ['公司的模型'])

  await press('.st-settings', 'AI 接入')
  await it.until(() => read(page), value => value.includes('桌面应用里才能复制'), '网页里打开时说清楚')
  await press('.st-settings', '通用')
  await press(page, 'English')
  await it.until(() => windowNow(it), value => value === 'Settings', '换成英文')
  const chinese = await it.run(`document.querySelector('.st-root').innerText.split('\\n').filter(line => /[\\u3400-\\u9fff]/.test(line))`)
  assert.deepEqual(chinese.sort(), ['合成宿主检查', '简体中文'].sort(), '只剩画板自己的名字和语言自己的名字')
  await press(page, '简体中文')
  await it.until(() => windowNow(it), value => value === '设置', '换回来')
  await press('.st-settings', '关闭')
  await there('.ui-dialog', 0)
  await boardHears(it)
  assert.deepEqual(it.writes.filter(write => /generate|images\//.test(write)), [], '不去调用生图服务')
  report.models = (await kept()).models.length
}

// The pictures made for the board: none, then three, one downloaded and one put on the board.
async function libraryPart(it, report) {
  await it.load()
  const { there, shapes } = hands(it), { press, read } = words(it)
  const open = async () => {
    await press('.st-top', 'hiCanvas 菜单')
    await press('.ui-menu', '图片结果库')
    await there('.st-library')
  }
  await open()
  await it.until(() => read('.st-library'), value => value.includes('还没有图'), '一张都没有')
  await it.picture('library-none')
  await press('.st-library', '关闭')
  await there('.ui-dialog', 0)

  const folder = join(process.env.HICANVAS_CANVAS_DIR, 'conversations', it.board, 'assets')
  await mkdir(folder, { recursive: true })
  const made = [[320, 480, '#2463eb'], [480, 320, '#d9482b'], [400, 400, '#2f7a55']], files = []
  for (const [at, [width, height, colour]] of made.entries()) {
    const png = await it.run(`(canvas => {
      Object.assign(canvas, { width: ${width}, height: ${height} })
      const context = canvas.getContext('2d')
      context.fillStyle = '${colour}'
      context.fillRect(0, 0, ${width}, ${height})
      return canvas.toDataURL('image/png').split(',')[1]
    })(document.createElement('canvas'))`)
    const file = join(folder, `generated-made-up-${at}.png`), when = new Date(Date.now() - at * 3600000)
    await writeFile(file, Buffer.from(png, 'base64'))
    await utimes(file, when, when)
    files.push(file)
  }
  await open()
  await there('.st-kept', 3)
  const drawn = () => it.run(`[...document.querySelectorAll('.st-kept img')].filter(e => e.naturalWidth > 0).length`)
  await it.until(drawn, value => value === 3, '小图画出来')
  assert.deepEqual(await it.run(`[...document.querySelectorAll('.st-kept p')].map(e => e.textContent)`), ['刚刚', '1 小时前', '2 小时前'])
  await it.picture('library')
  await press('.st-kept:nth-child(2)', '下载')
  const [download] = await it.until(async () => it.downloads, value => value.length === 1, '下载')
  assert.deepEqual([download.name, await readFile(download.path)], ['generated-made-up-1.png', await readFile(files[1])])
  await press('.st-kept:nth-child(3) .st-kept-tools', '放到画板上')
  await there('.ui-dialog', 0)
  const added = await it.until(async () => (await shapes()).filter(shape => shape.type === 'image'), value => value.length === 1, '放到画板上')
  assert.deepEqual([added[0].props.w, added[0].props.h], [400, 400])
  await boardHears(it)
  report.downloaded = download.name
}

export const studioCornerParts = Object.freeze({
  menu: { steps: menuPart }, boards: { steps: boardsPart }, settings: { steps: settingsPart }, library: { steps: libraryPart },
})
