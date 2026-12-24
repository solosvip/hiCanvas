import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { prepareNodeTextLayout } from '../../server/text-layout.mjs'
import { getShapeTextLayout } from '../../renderer/geometry.js'
import { doc, formatCases, h, link, p, pasteCases, show, t } from './text-format-cases.js'
import { formattedPastes } from './clipboard-formats.js'
import { untilDrawn } from './wait-ready.mjs'

// Nothing may open: new windows and navigations are recorded and refused.
export async function prepareTextFormatProbe(window) {
  const opened = []
  window.webContents.setWindowOpenHandler(({ url }) => { opened.push(url); return { action: 'deny' } })
  for (const event of ['will-navigate', 'will-redirect']) window.webContents.on(event, (detail, url) => { detail.preventDefault(); opened.push(`${event} ${url}`) })
  // WebKit asks for a link's address before its window can be shut. That goes nowhere, and is not a
  // request of the page's own, which the suite counts.
  await window.context?.route(url => ['example.com', 'example.invalid'].includes(url.hostname),
    route => route.request().isNavigationRequest() ? route.abort() : route.fallback())
  return { opened }
}

const A = 'https://example.invalid/a'
// How many of the cases of text-format-cases.js and clipboard-formats.js go in a stage: a few seconds of them.
const together = 16
// Native keys, typing and clicks; pastes are synthetic events with their own
// data, the system clipboard is never touched. Only the starting content and
// caret of a case are set through the editor.
export async function textFormatSmoke(target, output, { opened }, stage) {
  prepareNodeTextLayout()
  const contents = target.webContents, evaluate = code => contents.executeJavaScript(code), cases = [], shots = []
  const flush = () => evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))')
  const state = () => evaluate('window.__HICANVAS_RENDERER_PREVIEW__.getState()')
  const check = (value, message) => { if (!value) throw new Error(message) }
  const equal = (actual, expected, message) =>
    check(JSON.stringify(actual) === JSON.stringify(expected), `${message}：应为 ${JSON.stringify(expected)}，实为 ${JSON.stringify(actual)}`)
  async function until(predicate, label) {
    const end = Date.now() + 10000
    while (Date.now() < end) {
      const value = await state()
      if (value?.error) throw new Error(value.error)
      if (value && predicate(value)) return value
      await delay(20)
    }
    throw new Error(`格式回归等待超时：${label}`)
  }
  // Mod is Command on the Mac and Control elsewhere, as the editor reads it (#316).
  const names = { Mod: process.platform === 'darwin' ? 'meta' : 'control', Shift: 'shift', Alt: 'alt' }
  // The Mac's WebKit goes to buttons with Option+Tab: its Tab alone stops at fields (the shell's
  // stops at buttons too, #688).
  const toButton = process.platform === 'darwin' ? 'Alt+Tab' : 'Tab'
  async function key(keys) {
    const [name, ...held] = keys.split('+').reverse(), modifiers = held.map(value => names[value])
    const keyCode = { Enter: 'Return', ArrowRight: 'Right' }[name] || name
    contents.sendInputEvent({ type: 'keyDown', keyCode, modifiers })
    if (name === 'Enter') contents.sendInputEvent({ type: 'char', keyCode: '\r', modifiers })
    contents.sendInputEvent({ type: 'keyUp', keyCode, modifiers })
    await flush()
  }
  async function type(text) {
    for (const keyCode of text) for (const phase of ['keyDown', 'char', 'keyUp']) contents.sendInputEvent({ type: phase, keyCode })
    await flush()
  }
  async function mouse(type, x, y, { drag = false } = {}) {
    contents.sendInputEvent({ type, x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1, modifiers: drag ? ['leftButtonDown'] : [] })
    await flush()
  }
  const click = async (x, y) => { await mouse('mouseDown', x, y); await mouse('mouseUp', x, y) }
  const shot = async name => { await delay(120); shots.push(name); await writeFile(join(output, `${name}.png`), (await contents.capturePage()).toPNG()) }
  const box = selector => evaluate(`(()=>{const n=document.querySelector(${JSON.stringify(selector)});if(!n||!n.getClientRects().length)return null
    const r=n.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()`)
  const press = async id => {
    const b = await box(`[data-text-format="${id}"]`)
    check(b, `没有显示按钮 ${id}`)
    await click(b.x + b.w / 2, b.y + b.h / 2)
  }
  const pressed = () => evaluate(`[...document.querySelectorAll('[data-text-formats] [aria-pressed="true"]')].map(n=>n.dataset.textFormat)`)
  const bar = () => box('[data-text-toolbar]')
  // The bar shows or hides a frame or two after the key or pointer that changes it, later on a busy
  // machine (#469): waited for, as long as `until` waits for the editor.
  async function barShown(expected, message) {
    const end = Date.now() + 10000
    while (Date.now() < end) { if (Boolean(await bar()) === expected) return; await delay(20) }
    throw new Error(message)
  }
  const focus = () => evaluate(`(at=>at?.closest?.('[data-text-link-input]')?'link':at?.closest?.('.tiptap')?'text'
    :at?.closest?.('[data-text-toolbar]')?'bar':at?.id||at?.tagName)(document.activeElement)`)
  // WebKit ends a whole paragraph's words with a line break, which is not selected text.
  const selected = () => evaluate("window.getSelection().toString().replace(/\\n$/, '')")
  // The letters being edited: the bar keeps its distance from them, not from the line they stand in.
  const words = () => evaluate(`(() => {
    const node = document.createTreeWalker(document.querySelector('.tiptap'), NodeFilter.SHOW_TEXT).nextNode(), range = document.createRange()
    range.selectNodeContents(node)
    const { x, y, width: w, height: h } = range.getBoundingClientRect()
    return { x, y, w, h }
  })()`)
  // A window is told of a moment after the page opens it: waited for where one is due, and given
  // the time to show where none is.
  async function opens(expected, message) {
    const end = Date.now() + 10000
    if (!expected.length) await delay(300)
    while (opened.length < expected.length && Date.now() < end) await delay(20)
    equal(opened.splice(0), expected, message)
  }
  const content = async () => show((await state()).textEditing.content)
  async function load(...commands) {
    const url = new URL(contents.getURL())
    url.search = `?gallery=text-format&edgeScrolling=0&commands=${encodeURIComponent(JSON.stringify(commands))}`
    await target.loadURL(url.href)
    await untilDrawn(evaluate)
    // Nothing but the board: the preview's own controls would cover its edges.
    await evaluate(`document.head.append(Object.assign(document.createElement('style'),{textContent:'body > :not(#canvas){visibility:hidden}'}))
      document.querySelector('#canvas').focus();void 0`)
  }
  const shape = (shapeType, richText, rest = {}) =>
    ({ type: 'create_shape', id: 'shape:it', shapeType, x: 400, y: 400, ...rest, props: { richText, font: 'sans', ...rest.props } })
  const saved = s => show(s.textShapes[0].props.richText)
  async function edit(x, y) {
    await contents.doubleClick(Math.round(x), Math.round(y))
    await until(value => value.textEditing, '进入编辑')
    await flush()
    // The text takes the keys, with what it opens on selected, a moment after editing starts; a key
    // sent before that is lost, later on a busy machine (#469).
    const end = Date.now() + 10000
    while (await focus() !== 'text') { if (Date.now() > end) throw new Error('进入编辑后焦点没有进文字'); await delay(20) }
  }
  const open = async (richText, rest = {}) => {
    await load(shape('text', richText, rest))
    await edit((rest.x ?? 400) + 14, (rest.y ?? 400) + 15)
  }
  const layoutsMatch = async label => {
    const { textShapes, textLayouts } = await state()
    for (const record of textShapes.filter(record => record.type !== 'frame')) {
      equal(getShapeTextLayout(record), textLayouts[record.id], `Node 与浏览器排版不同：${label}`)
    }
  }
  async function start(richText, selection) {
    const select = { all: 'e.commands.selectAll()', end: 'end()' }[selection] ?? `e.commands.setTextSelection(${JSON.stringify(selection)})`
    await evaluate(`(()=>{const e=document.querySelector('.tiptap').editor;e.commands.setContent(${JSON.stringify(richText)},{emitUpdate:true});
      const end=()=>{let at=e.state.doc.content.size-1;e.commands.setTextSelection(at);while(!e.state.selection.$from.parent.isTextblock)e.commands.setTextSelection(--at)};
      ${select};e.view.focus()})();void 0`)
    await flush()
  }

  // One case of each table, and its name: what the keys leave, what a paste leaves, and that the same HTML becomes the
  // same content as it does on the board. There, blocks are pasted between two others, where none of them joins what was
  // there before.
  async function keyed([name, richText, selection, ...steps]) {
    await start(richText, selection)
    if (steps.includes('Mod+Z')) await delay(700)
    for (let i = 0; i < steps.length; i += 2) {
      if (steps[i].startsWith('type ')) await type(steps[i].slice(5))
      else await key(steps[i])
      equal(await content(), steps[i + 1], `${name}：${steps[i]}`)
    }
    return name
  }
  async function paste(types) {
    await evaluate(`(()=>{const data=new DataTransfer();for(const [type,value] of Object.entries(${JSON.stringify(types)}))data.setData(type,value)
      document.querySelector('.tiptap').dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}))})();void 0`)
    await flush()
  }
  async function pasted([name, richText, selection, types, result]) {
    await start(richText, selection)
    await paste(types)
    equal(await content(), result, `粘贴：${name}`)
    return `粘贴：${name}`
  }
  async function pastedAsOnBoard([name, html, onBoard, result = onBoard]) {
    const blocks = /^<(?:p|h\d|ul|ol|li|dl|div|table|blockquote|pre|details)\b/.test(html)
    await start(doc(blocks ? p(t('XY')) : p()), 'end')
    await paste({ 'text/html': blocks ? `<p>s</p>${html}<p>e</p>` : html })
    equal(await content(), blocks ? `p("XYs") ${result} p("e")` : result, `粘贴，和画布一致：${name}`)
    return `粘贴，和画布一致：${name}`
  }
  // Every reading, with real keys; each result is also laid out in both places.
  const all = [[keyed, formatCases], [pasted, pasteCases], [pastedAsOnBoard, formattedPastes]].flatMap(([run, table]) => table.map(one => () => run(one)))
  for (let first = 0; first < all.length; first += together) {
    if (stage(`格式和粘贴，从第 ${first + 1} 个起`)) {
      await open(doc(p(t('start'))))
      for (const run of all.slice(first, first + together)) {
        const name = await run()
        await layoutsMatch(name)
        cases.push(name)
      }
      check(!await evaluate('window.__pwned'), '粘贴执行了脚本')
    }
  }
  if (stage('进入编辑、整次保存与撤销')) {
    await open(doc(p(t('start'))))
    await key('Tab')
    equal([await content(), await selected()], ['p("start")', 'start'], '进入时是全选，Tab 不动')
    await start(doc(p(t('ab'))), 'end')
    await key('Alt+Enter')
    equal(await content(), 'p("ab")', 'Alt+回车没有动作')
    await start(doc(p(t('Alpha Beta'))), 'all')
    await key('Mod+B')
    await key('Escape')
    equal(saved(await until(value => !value.textEditing && value.revision === '1', '保存')), 'p("Alpha Beta":B)', '保存的格式')
    await key('Mod+Z')
    equal(saved(await until(value => value.revision === '2', '整次撤销')), 'p("start")', '一次撤销回到编辑前')
    // Selected but not being edited: the same keys are the canvas's own.
    await load(shape('text', doc(p(t('Alpha')))))
    await click(414, 415)
    await key('Mod+B')
    await key('Mod+I')
    equal([saved(await state()), (await state()).revision], ['p("Alpha")', '0'], '只选中时格式键不改文字')
    cases.push('整次保存与撤销')
  }

  // The bar: where it is, when it shows, what it does.
  if (stage('浮动栏的位置和按钮')) {
    await open(doc(p(t('Alpha Beta Gamma Delta'))))
    const textBox = await box('.tiptap'), first = await bar()
    equal([first.w, first.h], [220, 40], '浮动栏尺寸')
    equal([first.x, first.y], [Math.round(textBox.x + textBox.w / 2 - 110), Math.round((await words()).y - 48)], '浮动栏位置')
    equal(await evaluate(`[...document.querySelectorAll('[data-text-formats] button')].map(n=>{
      const r=n.getBoundingClientRect(),i=n.querySelector('svg').getBoundingClientRect()
      return [n.ariaLabel,r.x-${first.x},r.y-${first.y},r.width,r.height,i.x-r.x,i.y-r.y,i.width,i.height]})`),
    ['粗体', '斜体', '代码', '链接', '项目符号列表', '高亮'].map((label, i) => [label, i * 36, 0, 40, 40, 12, 12, 16, 16]), '六个按钮与图标的位置')
    equal(await evaluate("getComputedStyle(document.querySelector('[data-text-toolbar]')).boxShadow"),
      'rgba(0, 0, 0, 0.28) 0px 1px 2px 0px, rgba(0, 0, 0, 0.14) 0px 2px 6px 0px, rgb(255, 255, 255) 0px 0px 0px 1px inset', '浮动栏阴影')
    await mouse('mouseMove', first.x + 20, first.y + 20)
    await shot('toolbar-hover')
    for (const id of ['bold', 'italic', 'code', 'highlight']) {
      await press(id)
      equal([await focus(), await selected()], ['text', 'Alpha Beta Gamma Delta'], `点 ${id} 后焦点与选区`)
    }
    equal(await content(), 'p("Alpha Beta Gamma Delta":BCHI)', '四个按钮')
    equal(await pressed(), ['bold', 'italic', 'code', 'highlight'], '按下状态')
    await shot('toolbar-pressed')
    await press('bulletList')
    equal(await content(), 'ul(li(p("Alpha Beta Gamma Delta":BCHI)))', '列表按钮')
    for (const id of ['bulletList', 'bold', 'italic', 'code', 'highlight']) await press(id)
    equal(await content(), 'p("Alpha Beta Gamma Delta")', '再点一次全部取消')
    equal(await pressed(), [], '取消后的按下状态')
    cases.push('浮动栏的位置和按钮')
  }
  if (stage('浮动栏什么时候显示')) {
    await open(doc(p(t('Alpha Beta Gamma Delta'))))
    await key('ArrowRight')
    await barShown(false, '只有光标时浮动栏没有收起')
    const b = await box('.tiptap')
    await mouse('mouseDown', b.x + 4, b.y + 15)
    await barShown(false, '按下时浮动栏没有收起')
    await mouse('mouseMove', b.x + 120, b.y + 15, { drag: true })
    await barShown(false, '拖选时浮动栏没有收起')
    await mouse('mouseUp', b.x + 120, b.y + 15)
    await barShown(true, '松手后浮动栏没有出现')
    await shot('toolbar-part')
    await key('ArrowRight')
    await barShown(false, '收起选区后浮动栏没有收起')
    await key('Shift+Left')
    await barShown(true, '键盘选字后浮动栏没有出现')
    await type('x')
    await barShown(false, '打字后浮动栏没有收起')
    await key('Mod+A')
    await barShown(true, '全选后浮动栏没有出现')
    const still = await bar()
    contents.sendInputEvent({ type: 'mouseWheel', x: 700, y: 600, deltaX: 0, deltaY: 60, canScroll: true })
    await flush()
    await delay(60)
    const moved = await bar(), textMoved = await words()
    check(Math.abs(moved.y - Math.round(textMoved.y - 48)) < .01 && moved.y !== still.y, `浮动栏没有跟随画布：${JSON.stringify([still, moved, textMoved])}`)
    await click(1200, 700)
    await until(value => !value.textEditing, '点空白结束')
    await barShown(false, '结束编辑后浮动栏还在')
    cases.push('浮动栏显示时机')
  }
  for (const [name, rest, side] of [
    ['top', { x: 600, y: 10 }, 'below'], ['left', { x: 2, y: 400 }, 'above'], ['right', { x: 1200, y: 400 }, 'above'],
    ['bottom', { x: 600, y: 760 }, 'above'], ['rotated', { x: 600, y: 300, rotation: .5 }, 'above'],
  ]) {
    if (stage(`浮动栏靠边与旋转：${name}`)) {
      await open(doc(p(t('Edge'))), rest)
      await shot(`toolbar-${name}`)
      const placed = await bar(), text = await words()
      check(placed.x >= 16 && placed.y >= 16 && placed.x + 220 <= 1264 && placed.y + 40 <= 784, `${name}：浮动栏出界 ${JSON.stringify(placed)}`)
      check(placed.y === Math.round(side === 'below' ? text.y + text.h + 8 : text.y - 48), `${name}：浮动栏上下位置 ${JSON.stringify([placed, text])}`)
      cases.push(`浮动栏靠边与旋转：${name}`)
    }
  }

  // The link panel.
  const field = () => evaluate("(n=>[n.value,n.selectionStart,n.selectionEnd])(document.querySelector('[data-text-link-input]'))")
  const linked = 'p("Alpha Beta":L(https://example.com/x))'
  if (stage('链接面板：填一条')) {
    await open(doc(p(t('Alpha Beta'))))
    const before = await bar()
    await press('link')
    const panel = await bar()
    equal([panel.x, panel.y, panel.h], [before.x, before.y, 40], '链接面板接在浮动栏原位')
    equal([panel.w, await focus(), (await field())[0]], [232, 'link', ''], '空的链接面板')
    equal(await evaluate(`[...document.querySelectorAll('[data-text-link-panel] button')].map(n=>
      [n.ariaLabel,n.disabled,n.getBoundingClientRect().x-document.querySelector('[data-text-toolbar]').getBoundingClientRect().x])`),
    [['访问链接', true, 156], ['删除链接', true, 192]], '面板按钮')
    check((await state()).textEditing && (await state()).inputContext.owner === 'text-tools', '填地址时编辑应继续')
    await shot('link-empty')
    await type('javascript:alert(1)')
    await key('Enter')
    equal([await focus(), await evaluate("document.querySelector('[data-text-link-input]').ariaInvalid"), await content()], ['link', 'true', 'p("Alpha Beta")'],
      '不能作链接的地址不生效')
    await shot('link-invalid')
    await key('Mod+A')
    await type('example.com/x')
    equal(await evaluate("[...document.querySelectorAll('[data-text-link-panel] button')].map(n=>n.disabled)"), [false, true], '填好后可以访问')
    await shot('link-filled')
    await key('Enter')
    equal([await content(), await focus(), await selected()], [linked, 'text', 'Alpha Beta'], '回车应用')
    equal(await pressed(), ['link'], '链接按下状态')
    await shot('link-applied')
    await key('Mod+Shift+K')
    equal([await focus(), await field()], ['link', ['https://example.com/x', 0, 21]], '快捷键打开并填好原地址')
    await shot('link-existing')
    await type('z')
    await key('Escape')
    equal([await content(), await focus(), Boolean((await state()).textEditing)], [linked, 'text', true], 'Esc 不应用也不退出编辑')
    cases.push('链接面板：填一条')
  }
  if (stage('链接面板：访问、删掉、邮箱和清空')) {
    await open(doc(p(t('start'))))
    await start(doc(p(t('Alpha Beta', link('https://example.com/x')))), 'all')
    await key('Mod+Shift+K')
    await press('visit')
    await opens(['https://example.com/x'], '访问链接')
    check((await state()).textEditing, '访问链接后编辑应继续')
    await press('remove')
    equal([await content(), await focus()], ['p("Alpha Beta")', 'text'], '删除链接')
    await key('Mod+Shift+K')
    await type('a@example.invalid')
    await key(toButton)
    equal([await focus(), await content()], ['bar', 'p("Alpha Beta")'], 'Tab 到按钮不应用')
    await key(`Shift+${toButton}`)
    await key('Enter')
    equal(await content(), 'p("Alpha Beta":L(mailto:a@example.invalid))', '邮箱地址')
    await key('Mod+Shift+K')
    await key('Mod+A')
    await key('Backspace')
    await key('Enter')
    equal(await content(), 'p("Alpha Beta")', '清空即删除')
    cases.push('链接面板：访问、删掉、邮箱和清空')
  }
  if (stage('链接面板：光标和点别处')) {
    await open(doc(p(t('start'))))
    await start(doc(p(t('a '), t('mid', link(A)), t(' z'))), 4)
    await key('Mod+Shift+K')
    equal([await focus(), (await field())[0]], ['link', A], '光标在链接里打开整条链接')
    await shot('link-caret')
    await key('Mod+A')
    await type('https://example.invalid/b')
    await key('Enter')
    equal([await content(), await selected()], ['p("a " "mid":L(https://example.invalid/b) " z")', ''], '改整条链接，光标不动')
    await start(doc(p(t('plain'))), 2)
    await key('Mod+Shift+K')
    equal([await focus(), Boolean(await bar())], ['text', false], '光标不在链接里时没有动作')
    await start(doc(p(t('Alpha Beta'))), 'all')
    await key('Mod+Shift+K')
    await type('example.com')
    await click(1200, 700)
    equal(saved(await until(value => !value.textEditing, '点画布结束')), 'p("Alpha Beta":L(https://example.com))', '点别处先应用再结束')
    await layoutsMatch('链接')
    cases.push('链接面板：光标和点别处')
  }

  // An annotation ends as soon as the focus leaves its text; the bar is not leaving.
  if (stage('标注里的格式与链接')) {
    await load()
    await key('C')
    await mouse('mouseDown', 300, 300)
    await mouse('mouseMove', 600, 300, { drag: true })
    await mouse('mouseUp', 600, 300)
    await until(value => value.textEditing, '标注进入编辑')
    await type('note')
    await key('Mod+A')
    await press('bold')
    await press('link')
    equal([await focus(), Boolean((await state()).textEditing)], ['link', true], '标注里填链接地址')
    await type('example.com')
    await key('Enter')
    equal([await content(), await focus()], ['p("note":BL(https://example.com))', 'text'], '标注里的格式与链接')
    await shot('toolbar-annotation')
    await key('Escape')
    await until(value => !value.textEditing && value.revision === '1', '标注保存')
    cases.push('标注里的格式与链接')
  }

  // Links on the board: the painted letters are what can be clicked.
  const rich = doc(p(t('aa '), t('LINK', link(A)), t(' bb')))
  const painted = () => evaluate(`(()=>{const w=document.createTreeWalker(document.querySelector('[data-shape-id="shape:it"]'),NodeFilter.SHOW_TEXT)
    while(w.nextNode())if(w.currentNode.data==='LINK'){const r=document.createRange();r.selectNodeContents(w.currentNode)
      const b=r.getBoundingClientRect();return {x:b.x,y:b.y,w:b.width,h:b.height}}
    return null})()`)
  const cursor = () => evaluate("document.querySelector('#canvas').style.cursor")
  for (const [name, type, props] of [
    ['文字', 'text', {}], ['图形', 'geo', { w: 300, h: 160 }], ['实心图形', 'geo', { w: 300, h: 160, fill: 'solid', align: 'end' }],
    ['便签', 'note', {}], ['箭头', 'arrow', { end: { x: 300, y: 0 } }], ['放大的文字', 'text', { scale: 2 }],
  ]) {
    if (stage(`点开画布上的链接：${name}`)) {
      await load(shape(type, rich, { props }))
      await delay(60)
      const b = await painted()
      check(b, `${name}：没有画出链接`)
      const middle = b.y + b.h / 2
      for (const [label, x, hit] of [
        ['左端内', b.x + 1.5, true], ['中间', b.x + b.w / 2, true], ['右端内', b.x + b.w - 1.5, true],
        ['左端外', b.x - 2.5, false], ['右端外', b.x + b.w + 2.5, false],
      ]) {
        await mouse('mouseMove', x, middle)
        equal(await cursor() === 'pointer', hit, `${name} ${label}的指针`)
      }
      await click(b.x + b.w / 2, middle)
      await opens([A], `${name} 点开链接`)
      check(!(await state()).textEditing, `${name} 点开链接不应进入编辑`)
      if (type === 'note') await shot('link-note')
      await delay(500)
      await click(b.x - 12, middle)
      await opens([], `${name} 旁边的字`)
      cases.push(`点开画布上的链接：${name}`)
    }
  }
  if (stage('打不开的链接，和拖着链接走')) {
    await load(shape('text', doc(h(2, t('LINK', link('javascript:window.__pwned=1'))))))
    await delay(60)
    const bad = await painted()
    await mouse('mouseMove', bad.x + 10, bad.y + 10)
    check(await cursor() !== 'pointer', '不能打开的链接不该显示手形')
    await click(bad.x + 10, bad.y + 10)
    await opens([], '危险地址不打开')
    check(!await evaluate('Boolean(window.__pwned)'), '危险地址执行了脚本')
    await load(shape('text', rich))
    await delay(60)
    const b = await painted(), x = b.x + b.w / 2, y = b.y + b.h / 2
    await mouse('mouseDown', x, y)
    await mouse('mouseMove', x + 40, y, { drag: true })
    await mouse('mouseUp', x + 40, y)
    await opens([], '拖动不打开')
    cases.push('打不开的链接，和拖着链接走')
  }

  await writeFile(join(output, 'text-format.json'), JSON.stringify({ cases, shots, nativeInput: true, systemIme: false, systemClipboard: false }, null, 2))
  return { cases: cases.length, shots, nativeInput: true, systemIme: false, systemClipboard: false }
}
