import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { detailsReadings } from './details-fixture.js'
import { selectionCorner } from './outlines-probe.mjs'
import { themeBoard, themeCard, themeFrame, themePaper, themeReadings } from './theme-readings.js'
import { untilDrawn } from './wait-ready.mjs'

const rgb = hex => [1, 3, 5].map(i => Number.parseInt(hex.slice(i, i + 2), 16))
const blend = (under, over, alpha) => under.map((value, i) => value + (over[i] - value) * alpha)
const cardCopy = { light: detailsReadings.light.card.copy, dark: detailsReadings.dark.card.copy }
const css = hex => `rgb(${rgb(hex).join(', ')})`

// Native keys, clicks and a real change of the computer's theme (this test process only). Pixels are read from the
// window and from a real export. Each stage from a board of its own (#883).
export async function themeSmoke(target, output, stage) {
  const contents = target.webContents, evaluate = code => contents.executeJavaScript(code), shots = [], results = { pixels: 0, exported: 0 }
  // The computer's light or dark (#622: WebKit's page is told; Electron's nativeTheme was set).
  const system = source => target.systemTheme(source)
  const flush = () => evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))')
  const state = () => evaluate('window.__HICANVAS_RENDERER_PREVIEW__.getState()')
  const check = (value, message) => { if (!value) throw new Error(message) }
  const equal = (actual, expected, message) => check(JSON.stringify(actual) === JSON.stringify(expected), `${message}：应为 ${JSON.stringify(expected)}，实为 ${JSON.stringify(actual)}`)
  async function until(predicate, label) {
    const end = Date.now() + 10000
    while (Date.now() < end) { const value = await state(); if (value?.error) throw new Error(value.error); if (value && predicate(value)) return value; await delay(20) }
    throw new Error(`深浅画面等待超时：${label}`)
  }
  const mouse = async (type, x, y, modifiers = []) => { contents.sendInputEvent({ type, x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1, modifiers }); await flush() }
  const click = async (x, y) => { await mouse('mouseMove', x, y); await mouse('mouseDown', x, y); await mouse('mouseUp', x, y) }
  const key = async (keyCode, modifiers = []) => { for (const type of ['keyDown', 'keyUp']) contents.sendInputEvent({ type, keyCode, modifiers }); await flush() }
  const style = (selector, ...names) => evaluate(`(()=>{const n=document.querySelector(${JSON.stringify(selector)});if(!n)return null;const s=getComputedStyle(n);return ${JSON.stringify(names)}.map(k=>s.getPropertyValue(k))})()`)
  // The page's own pixels at 2x (#622: WebKit's screenshot; Electron's window enlarged a 1x surface).
  async function capture(name) {
    await flush(); await delay(150)
    const image = await contents.capturePage(), png = image.toPNG(), bitmap = image.toBitmap(), { width } = image.getSize(), ratio = width / 1280
    equal(ratio, 2, '截图倍数')
    if (name) { shots.push(name); await writeFile(join(output, `${name}.png`), png) }
    return (x, y) => { const at = (Math.round(y * ratio) * width + Math.round(x * ratio)) * 4; return [bitmap[at + 2], bitmap[at + 1], bitmap[at]] }
  }
  const near = (actual, expected, message, tolerance = 1) => { results.pixels++; check(actual.every((value, i) => Math.abs(value - expected[i]) <= tolerance), `${message}：应为 ${expected.map(Math.round)}，实为 ${actual}`) }
  // What must be on the page, and in a picture of it, at each flat place.
  function checkBoard(color, cells, theme, where) {
    const readings = Object.fromEntries(themeReadings(theme).map(row => [row.color, row])), board = rgb(themeBoard[theme]), frame = themeFrame[theme]
    for (const cell of cells) {
      const row = readings[cell.color], label = `${where} ${theme} ${cell.color}`
      if (cell.note) near(color(cell.x, cell.y), rgb(row.note), `${label} 便签`, 3)
      else if (cell.highlight) near(color(cell.x, cell.y), blend(blend(board, rgb(row.highlighter), .82), rgb(row.highlighter), .35), `${label} 荧光笔`, 2)
      else {
        near(color(cell.edge.x, cell.edge.y), rgb(row.ink), `${label} ${cell.fill} 描边`)
        if (cell.fill !== 'pattern') near(color(cell.x, cell.y), { none: board, solid: rgb(row.solid), semi: rgb(themePaper[theme]), fill: rgb(row.ink), 'lined-fill': rgb(row.lined) }[cell.fill], `${label} ${cell.fill}`)
        else {
          // Between the marks lies the paper, on them the pattern colour.
          const seen = []
          for (let dx = -8; dx <= 8; dx++) for (let dy = -8; dy <= 8; dy++) seen.push(color(cell.x + dx, cell.y + dy))
          // WebKit's export draws the hatching up to 5 off Chromium's (#622); a theme's pattern colours lie more than 25 apart.
          const within = { 底: 3, 斜线: where === '导出' ? 6 : 3 }
          for (const [name, hex] of [['底', themePaper[theme]], ['斜线', row.pattern]]) {
            const distance = value => Math.max(...value.map((channel, i) => Math.abs(channel - rgb(hex)[i])))
            near(seen.reduce((best, value) => distance(value) < distance(best) ? value : best), rgb(hex), `${label} 图案${name}`, within[name])
          }
        }
      }
    }
    for (const [name, x] of [['黑', 880], ['红', 1080]]) { near(color(x + 130, 120), rgb(frame.fill), `${where} ${theme} ${name}画框底`); near(color(x - 1, 100), rgb(frame.stroke), `${where} ${theme} ${name}画框边线`) }
    near(color(1270, 780), board, `${where} ${theme} 画板底`)
    near(color(960, 520), rgb(cardCopy[theme]), `${where} ${theme} 书签底`)
  }
  async function load(query = 'theme=light') {
    const url = new URL(contents.getURL()); url.search = `?gallery=theme&edgeScrolling=0&${query}`
    await target.loadURL(url.href); await untilDrawn(evaluate); const value = await state()
    await evaluate("document.head.append(Object.assign(document.createElement('style'),{textContent:'body > :not(#canvas){visibility:hidden}'}));document.querySelector('#canvas').focus();void 0")
    return value
  }
  async function exported(theme, cells) {
    const data = await evaluate(`(async()=>{
      const [{ renderCanvasExport }, { createThemeFixture }, { pictureCanvas }] = await Promise.all([
        import('/renderer/index.js'), import('/tools/renderer-preview/theme-fixture.js'), import('/tools/renderer-preview/picture-canvas.js'),
      ])
      const { snapshot } = createThemeFixture()
      const ids=Object.values(snapshot.store).filter(r=>r.typeName==='shape'&&r.parentId.startsWith('page:')&&!['shape:missing-video','shape:embed'].includes(r.id)).map(r=>r.id)
      const {bytes}=await renderCanvasExport(snapshot,{theme:${JSON.stringify(theme)},background:'board',format:'png',scale:1,ids,bounds:{x:0,y:0,w:1280,h:800},document,host:document.querySelector('#canvas')})
      const context=await pictureCanvas(bytes,'image/png')
      const text=bytes=>{let binary='';for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(binary)}
      return {png:text(bytes),pixels:text(context.getImageData(0,0,1280,800).data)}})()`)
    shots.push(`theme-export-${theme}`); await writeFile(join(output, `theme-export-${theme}.png`), Buffer.from(data.png, 'base64'))
    const pixels = Buffer.from(data.pixels, 'base64'), color = (x, y) => [...pixels.subarray((y * 1280 + x) * 4, (y * 1280 + x) * 4 + 3)]
    checkBoard(color, cells, theme, '导出'); results.exported++
    // Outside the rounded corners of the card lies its shadow on the board, never a
    // light sheet behind it. And no shadow is painted inside it.
    for (const [x, y] of [[880, 420], [1049, 420], [880, 599], [1049, 599], [1050, 470], [1050, 560]]) { results.pixels++; check(color(x, y).every((value, i) => value <= rgb(themeBoard[theme])[i] + 1), `导出 ${theme} 书签外 ${x},${y} 比画板亮：${color(x, y)}`) }
    const card = rgb(cardCopy[theme]), border = rgb(themeCard[theme].border)
    for (const y of [470, 560]) for (const [x, expected] of [[880, border], [881, card], [884, card], [1048, card], [1049, border]]) near(color(x, y), expected, `导出 ${theme} 书签边缘 ${x},${y}`)
  }
  async function readings() {
    // Both themes, pixel for pixel, switched by the real key and back again.
    if (stage('两种主题的画面')) {
      const { themeCells } = await load(), before = await state()
      for (const [theme, name] of [['light', 'theme-light'], ['dark', 'theme-dark'], ['light', null]]) {
        const now = await state()
        equal([now.theme, now.themePreference], [theme, theme], '偏好与画面')
        equal(await style('[data-canvas-renderer]', 'background-color'), [css(themeBoard[theme])], '画板底色')
        checkBoard(await capture(name), themeCells, theme, '画面')
        // What the page draws around the objects, and only there.
        const ui = { light: ['#edf0f2', '#2e2e2e', '#c2410c', '#f9fafb'], dark: ['#1a1a1c', '#d9d9d9', '#ff8787', '#101011'] }[theme]
        const [placeholder, ink, error, board] = ui.map(css)
        equal(
          [
            ...await style('[data-video-state=missing] [data-media-placeholder] > rect', 'fill'),
            ...await style('[data-video-state=missing] [data-media-placeholder] > svg', 'stroke'),
          ],
          [placeholder, css(detailsReadings[theme].placeholder.ink)],
          `${theme} 缺视频占位`,
        )
        equal(
          [...await style('[data-generation-status]', 'color'), ...await style('[data-generation-status] small', 'color')],
          [ink, error],
          `${theme} 生成状态`,
        )
        equal(
          [...await style('[data-shape-link]', 'color'), ...await style('[data-shape-link] > span', 'background-color')],
          [ink, board],
          `${theme} 链接图标`,
        )
        for (const id of ['black', 'red']) {
          equal(
            await style(`[data-shape-id="shape:frame-${id}"] [data-frame-title-root]`, 'color'),
            [css(themeFrame[theme].title)],
            `${theme} 画框标题`,
          )
        }
        if (name) await key('/', ['meta'])
      }
      const after = await state()
      equal(
        [after.revision, after.camera, after.selectedIds, after.snapshotReads],
        [before.revision, before.camera, before.selectedIds, before.snapshotReads],
        '切换不碰画板、视角和选择，也不读快照',
      )
    }

    // The page is in one theme while an export of the other is made.
    for (const theme of ['light', 'dark']) {
      if (!stage(`导出 ${theme}`)) continue
      const { themeCells } = await load()
      await exported(theme, themeCells)
      equal((await state()).theme, 'light', '导出不改画面')
    }

    // Selection handles show the board, brush and links their own colours.
    if (stage('选框手柄和框选')) {
      await load()
      for (const theme of ['light', 'dark']) {
        await click(110, 36)
        equal((await state()).selectedIds, ['shape:black-solid'], '选中')
        equal(`rgb(${(await selectionCorner(evaluate)).fill.join(', ')})`, css(themeBoard[theme]), `${theme} 选框手柄`)
        await capture(`theme-selected-${theme}`)
        await mouse('mouseMove', 1260, 700)
        await mouse('mouseDown', 1260, 700)
        await mouse('mouseMove', 1160, 640, ['leftButtonDown'])
        near((await capture(`theme-brush-${theme}`))(1210, 670), blend(rgb(themeBoard[theme]), [147, 147, 147], 26 / 255), `${theme} 框选底色`)
        await mouse('mouseUp', 1160, 640)
        await key('/', ['meta'])
      }
      equal((await state()).theme, 'light', '切两次回到浅色')
    }

    // The computer's own theme, followed until somebody chooses.
    if (stage('跟随系统')) {
      await system('light')
      const { themeCells } = await load('theme=system')
      equal([(await state()).theme, (await state()).themePreference], ['light', 'system'], '跟随系统，浅色')
      await system('dark')
      await until(value => value.theme === 'dark', '跟随系统变深')
      checkBoard(await capture(), themeCells, 'dark', '跟随系统')
      await key('/', ['meta'])
      equal([(await state()).theme, (await state()).themePreference], ['light', 'light'], '选过之后')
      await system('light')
      await flush()
      await system('dark')
      await delay(200)
      equal((await state()).theme, 'light', '选过之后不再跟随')
    }

    // A switch while text is edited changes its colours and nothing else.
    for (const [id, x, y, light, dark] of [['shape:text', 1112, 203, '#1d1d1d', '#f2f2f2'], ['shape:geo', 1175, 335, '#e03131', '#e03131'], ['shape:note', 960, 270, '#000000', '#f2f2f2'], ['shape:frame-red', 1100, 26, '#000000', '#f2f2f2']]) {
      if (!stage(`编辑中切换 ${id}`)) continue
      await system('light')
      const { revision } = await load('theme=system')
      await contents.doubleClick(x, y); await until(value => value.textEditing?.id === id, `编辑 ${id}`); await flush()
      const editor = '[data-canvas-text-editor]'
      // → closes what the double click selected to a caret (#622: End only scrolls in a Mac's WebKit).
      await key('Right')
      await evaluate(`window.__node=document.querySelector('${editor}');void 0`)
      const read = () => evaluate(`(()=>{const n=document.querySelector('${editor}'),s=getComputedStyle(n),f=n.querySelector('.tiptap');return {same:n===window.__node,focus:n.contains(document.activeElement),text:f?f.textContent:n.value,at:f?[getSelection().anchorOffset,getSelection().focusOffset]:[n.selectionStart,n.selectionEnd],ink:s.color,caret:s.caretColor,mark:f?.querySelector('mark')?getComputedStyle(f.querySelector('mark')).backgroundColor:null}})()`)
      const was = await read(); check(id !== 'shape:frame-red' ? was.at[0] === was.at[1] : true, `${id} 光标没有收拢`); equal([was.same, was.focus, was.ink, was.caret], [true, true, css(light), css('#000000')], `${id} 浅色编辑`)
      await system('dark')
      await until(value => value.theme === 'dark', '编辑中变深')
      const now = await read()
      equal([now.same, now.focus, now.text, now.at, now.ink, now.caret], [true, true, was.text, was.at, css(dark), css('#f9fafb')], `${id} 编辑中切换`)
      if (was.mark) equal([was.mark, now.mark], [css('#fddd00'), css('#d1b500')], `${id} 高亮`)
      await capture(`theme-editing-${id.slice(6)}`)
      await key('Escape'); await until(value => !value.textEditing, '退出编辑'); equal((await state()).revision, revision, `${id} 没有改动`)
    }

    // The format bar and the selected words, both themes.
    for (const theme of ['light', 'dark']) {
      if (!stage(`格式栏 ${theme}`)) continue
      await load(`theme=${theme}`); await contents.doubleClick(1112, 203); await until(value => value.textEditing, '编辑'); await flush()
      const expected = { light: ['rgb(46, 46, 46)', 'rgb(252, 252, 252)', 'rgba(0, 0, 0, 0.28) 0px 1px 2px 0px, rgba(0, 0, 0, 0.14) 0px 2px 6px 0px, rgb(255, 255, 255) 0px 0px 0px 1px inset'], dark: ['rgb(217, 217, 217)', 'rgb(32, 32, 37)', 'rgba(0, 0, 0, 0.5) 0px 1px 3px 0px, rgba(0, 0, 0, 0.5) 0px 2px 12px 0px, rgb(53, 52, 66) 0px 0px 0px 1px inset'] }[theme]
      equal(await style('[data-canvas-text-editor]', 'color'), [{ light: 'rgb(29, 29, 29)', dark: 'rgb(242, 242, 242)' }[theme]], `${theme} 直接打开后编辑`)
      equal(await style('[data-text-toolbar]', 'color', 'background-color', 'box-shadow'), expected, `${theme} 格式栏`)
      equal(await evaluate(`(()=>{const s=getComputedStyle(document.querySelector('.tiptap p'),'::selection');return [s.color,s.backgroundColor]})()`), ['rgb(255, 255, 255)', css({ light: '#3182ed', dark: '#4387f4' }[theme])], `${theme} 选中文字`)
      await capture(`theme-toolbar-${theme}`); await key('Escape')
    }

    // The minimap is a canvas of its own: its colours are read again.
    if (stage('小地图')) {
      await load('theme=light')
      await evaluate("document.querySelector('[data-action=\"minimap\"]').click()")
      await until(value => value.minimap, '小地图')
      const map = async () => {
        await flush()
        await delay(100)
        return evaluate(`(() => {
          const canvas = document.querySelector('[data-minimap-canvas]'), seen = {}
          const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height)
          for (let i = 0; i < data.length; i += 4) {
            const color = [data[i], data[i + 1], data[i + 2]].join()
            seen[color] = (seen[color] || 0) + 1
          }
          return seen
        })()`)
      }
      await click(110, 36)
      for (const [theme, ...colors] of [
        ['light', '237,240,242', '110,116,119', '49,130,237'], ['dark', '26,26,28', '189,192,194', '67,135,244'],
      ]) {
        const seen = await map(), view = theme === 'light' ? [0, 0, 0] : [255, 255, 255]
        // Everything is inside the view here, so its veil lies on each colour.
        for (const color of colors) {
          const veiled = blend(color.split(',').map(Number), view, 26 / 255)
          check(
            Object.keys(seen).some(value => value.split(',').every((channel, i) => Math.abs(channel - veiled[i]) <= 2)) || seen[color],
            `${theme} 小地图缺少 ${color}：${JSON.stringify(Object.entries(seen).sort((a, b) => b[1] - a[1]).slice(0, 8))}`,
          )
        }
        await evaluate("document.querySelector('#canvas').focus();void 0")
        await key('/', ['meta'])
      }
    }
    if (!stage('宿主挂载')) return
    await load()
    // A host mounts in either theme, is refused a third one, and gets its element back unmarked.
    const mounted = await evaluate(`(async()=>{
      const [{mountCanvasRenderer},{createCanvasStore,createCanvasSnapshot}]=await Promise.all([import('/renderer/index.js'),import('/model/index.js')]),seen=[]
      for(const theme of [undefined,'light','dark','system']){
        const element=document.body.appendChild(document.createElement('div')),store=createCanvasStore();store.loadStoreSnapshot(createCanvasSnapshot())
        try{const view=mountCanvasRenderer(element,{store,theme});seen.push(element.dataset.canvasTheme);try{view.setTheme('system')}catch{seen.push('refused')}seen.push(element.dataset.canvasTheme);view.unmount()}catch{seen.push('refused')}
        seen.push(element.dataset.canvasTheme??'unmarked',element.childElementCount);element.remove()
      }
      return seen})()`)
    // The ink changes with the theme itself, whatever else the host does or does not update.
    const inks = await evaluate(`(async()=>{
      const [{mountCanvasRenderer},{createCanvasStore},{createThemeFixture}]=await Promise.all([import('/renderer/index.js'),import('/model/index.js'),import('/tools/renderer-preview/theme-fixture.js')])
      const element=document.body.appendChild(document.createElement('div')),store=createCanvasStore();store.loadStoreSnapshot(createThemeFixture().snapshot)
      const view=mountCanvasRenderer(element,{store,textEditing:{onChange(){}}}),ink=()=>getComputedStyle(element.querySelector('[data-canvas-text-editor]')).color
      view.setTextEditing({id:'shape:note',epoch:1,kind:'note',content:store.get('shape:note').props.richText});const seen=[ink()];view.setTheme('dark');seen.push(ink());view.unmount();element.remove();return seen})()`)
    equal(inks, ['rgb(0, 0, 0)', 'rgb(242, 242, 242)'], '单独切换主题')
    equal(mounted, ['light', 'refused', 'light', 'unmarked', 0, 'light', 'refused', 'light', 'unmarked', 0, 'dark', 'refused', 'dark', 'unmarked', 0, 'refused', 'unmarked', 0], '挂载、拒绝与卸载')
  }
  contents.debugger.attach('1.3')
  try {
    await contents.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true })
    await contents.debugger.sendCommand('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 2, mobile: false })
    await readings()
    return { ...results, shots }
  } finally {
    await system('system')
    await contents.debugger.sendCommand('Emulation.clearDeviceMetricsOverride').catch(() => {})
    contents.debugger.detach()
  }
}
