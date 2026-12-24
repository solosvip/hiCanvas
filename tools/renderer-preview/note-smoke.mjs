import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { untilDrawn } from './wait-ready.mjs'

// Every document change below is native pointer/key/text input. Script only
// reads the public preview state and DOM positions, or focuses the host.
// `stage` says which of its stages are this share's (native-part.mjs); each opens the board anew.
export async function noteSmoke(target, output, stage) {
  const contents = target.webContents, samples = []
  const evaluate = code => contents.executeJavaScript(code)
  const state = () => evaluate('window.__HICANVAS_RENDERER_PREVIEW__.getState()')
  const check = (ok, message) => { if (!ok) throw new Error(message) }
  async function until(predicate, label) {
    const end = Date.now() + 10000
    while (Date.now() < end) {
      const s = await state()
      if (s.error) throw new Error(s.error)
      if (predicate(s)) return s
      await delay(20)
    }
    throw new Error(`便签原生回归超时：${label}；${JSON.stringify(await state())}`)
  }
  const mouse = async (type, x, y, modifiers = type === 'mouseMove' ? ['leftButtonDown'] : []) => {
    contents.sendInputEvent({ type, x, y, button: 'left', clickCount: 1, modifiers })
    await delay(35)
  }
  const click = async (x, y, modifiers) => { await mouse('mouseDown', x, y, modifiers); await mouse('mouseUp', x, y, modifiers) }
  const key = async (keyCode, modifiers = []) => {
    for (const type of ['keyDown', 'keyUp']) contents.sendInputEvent({ type, keyCode, modifiers })
    await delay(35)
  }
  const text = async value => { await contents.insertText(value); await delay(50) }
  const record = (s, id) => s.noteRecords?.find(r => r.id === id) || s.selectedShapes.find(r => r.id === id)
  const notes = s => s.noteRecords.filter(r => r.type === 'note').length
  const snapping = s => s.overlays.some(o => o.kind === 'snap')
  const remember = async label => { samples.push({ label, ...await state() }) }
  const picture = async name => writeFile(join(output, name), (await contents.capturePage()).toPNG())
  // Writing in another note than this one, once the page has gone on to it.
  const writingOutside = id => s => s.textEditing?.kind === 'note' && s.textEditing.id !== id
  async function load(gallery = 'note-editing', name = 'Avery Longname') {
    const url = new URL(contents.getURL())
    url.search = `?gallery=${gallery}&edgeScrolling=0&displayName=${encodeURIComponent(name)}`
    await target.loadURL(url.href)
    await untilDrawn(evaluate)
    await evaluate("document.querySelector('#canvas').focus();void 0")
  }

  async function made() {
    await load('creation')
    await key('N'); await click(400, 350)
    let s = await until(s => s.textEditing?.kind === 'note', 'N单击进入便签文字')
    check(s.selectedShapes[0].x === 300 && s.selectedShapes[0].y === 250, 'N单击必须以200方纸居中')
    check(s.revision === '0' && s.selectedShapes[0].props.textFirstEditedBy === null, '创建空便签不应提前提交或署名')
    await text('Native note'); await key('Escape')
    s = await until(s => s.revision === '1' && !s.textEditing, '保存便签')
    const author = await evaluate("(()=>{const n=document.querySelector('[data-note-author]');return n&&{text:n.textContent,title:n.title}})()")
    check(author?.text === 'Avery' && author.title === 'Avery Longname', '宿主显示名未显示为作者第一段')
    await key('Z', ['meta'])
    await until(s => s.revision === '2' && s.renderedShapes === 0, '创建与首次文字整次撤销')
    await remember('create-author-single-undo')
  }
  async function draggedWhileMade() {
    await load('creation')
    await key('N'); await mouse('mouseDown', 300, 350); await mouse('mouseMove', 500, 450); await mouse('mouseUp', 500, 450)
    const s = await until(s => s.textEditing?.kind === 'note', '拖动便签')
    check(s.selectedShapes[0].x === 400 && s.selectedShapes[0].y === 350, '便签拖动应移动固定纸面而非拉伸')
    await key('Escape'); await remember('fixed-paper-drag')
  }
  async function besideByDot() {
    await load(); await click(400, 400)
    check((await state()).overlays.find(item => item.kind === 'note')?.handles.length === 4, '没有显示四个便签控制点')
    await click(500, 400)
    let s = await until(writingOutside('shape:note'), '右侧控制点创建')
    const { id } = s.textEditing
    check(record(s, id).x === 510 && record(s, id).y === 300, '右侧控制点未按10间隔创建相邻便签')
    await text('Neighbour'); await key('Escape')
    await until(s => s.revision === '1' && !s.textEditing, '相邻便签保存')
    await key('Z', ['meta']); s = await until(s => s.revision === '2', '撤销相邻便签')
    check(notes(s) === 4, '一次撤销没有移除整张相邻便签')
    await remember('plus-edit-undo')
  }
  // #292 legacy N08-N10: past 4 px the dot makes a new note under the pointer that follows it.
  async function dotDragged() {
    await load(); await click(400, 400)
    const before = notes(await state())
    await mouse('mouseDown', 500, 400); await mouse('mouseMove', 503, 401)
    let s = await state()
    check(notes(s) === before && s.mode !== 'dragging', '不到4像素不该长出便签')
    await mouse('mouseMove', 506, 403); s = await until(s => s.mode === 'dragging', '拖圆点')
    const id = s.selectedIds[0], { x, y } = record(s, id)
    check(id !== 'shape:note' && notes(s) === before + 1 && x === 406 && y === 303 && !s.overlays.some(o => o.kind === 'note'),
      `拖圆点没有在指针下长出：${JSON.stringify(record(s, id))}`)
    await mouse('mouseMove', 650, 450); await delay(120); await picture('dot-drag.png')
    await mouse('mouseUp', 650, 450); s = await until(s => s.textEditing?.id === id, '松手写新便签')
    check(record(s, id).x === 550 && record(s, id).y === 350 && s.revision === '0', '拖出的便签没跟到松手处或提前保存')
    await text('Dragged'); await key('Escape'); await until(s => s.revision === '1' && !s.textEditing, '拖出便签保存')
    await key('Z', ['meta']); s = await until(s => s.revision === '2', '撤销拖出便签')
    check(notes(s) === before, '一次撤销没有拿走拖出的便签')
    await remember('dot-drag')
  }
  async function dotLetGo() {
    await load(); await click(400, 400)
    const before = notes(await state())
    await click(500, 400, ['alt'])
    let s = await state()
    check(notes(s) === before && !s.textEditing && s.revision === '0', '按住 Option 点圆点不该长出便签')
    await load(); await click(400, 400)
    await mouse('mouseDown', 500, 400); await mouse('mouseMove', 506, 403); await mouse('mouseMove', 600, 420)
    const id = (await state()).selectedIds[0]
    await key('Escape'); await until(s => s.revision === '1', 'Esc 留下')
    await mouse('mouseUp', 620, 430); s = await state()
    check(record(s, id).x === 500 && record(s, id).y === 320 && !s.textEditing && s.selectedIds[0] === id && s.mode === 'idle',
      'Esc 后新便签应留在原处、选着、不写字')
    await remember('dot-escape-option')
  }
  async function goneOnByKeys() {
    await load(); await contents.doubleClick(400, 400)
    await until(s => s.textEditing?.id === 'shape:note', '源编辑')
    await text('Source native'); await key('Tab')
    let s = await until(s => s.revision === '1' && s.textEditing?.id !== 'shape:note', 'Tab续建')
    const { id } = s.textEditing
    check(record(s, id).x === 510, 'Tab不是向右续建')
    await text('Next native'); await key('Enter', ['meta'])
    s = await until(s => s.revision === '2' && s.textEditing?.id !== id, 'ModEnter续建')
    const next = record(s, s.textEditing.id)
    check(next.x === 510 && next.y === 510, 'ModEnter未结束源并向下续建')
    await key('Escape'); await remember('tab-mod-enter-continuation')
    await picture('notes.png')
  }
  async function scaled() {
    await load(); await contents.doubleClick(850, 600)
    await until(s => s.textEditing?.id === 'shape:scaled', '缩放便签编辑')
    const layout = await evaluate(`(()=>{const {left,top,width,transform}=document.querySelector('[data-canvas-text-editor]').style
      return{left:parseFloat(left),top:parseFloat(top),transform,width:parseFloat(width)}})()`)
    check(layout.left === 808 && Math.abs(layout.top - 592.578125) < .001 && layout.width === 168 && layout.transform.includes('0.5'),
      `缩放便签编辑区与纸面文字偏移：${JSON.stringify(layout)}`)
    await picture('scaled-note.png'); await key('Escape'); await remember('scaled-editor-layout')
  }
  async function rightToLeft() {
    await load(); await contents.doubleClick(400, 650)
    await until(s => s.textEditing?.id === 'shape:rtl', 'RTL源编辑'); await key('Tab')
    const s = await until(s => s.revision === '1' && s.textEditing?.id !== 'shape:rtl', 'RTL续建')
    check(record(s, s.textEditing.id).x === 90, 'RTL Tab没有向左续建')
    await key('Escape'); await remember('rtl-continuation')
  }
  async function snapped() {
    await load(); await mouse('mouseDown', 950, 400); await mouse('mouseMove', 619, 400)
    let s = await state()
    check(record(s, 'shape:moving').x === 510 && snapping(s), '9px内没有吸附或临时指示')
    await key('Escape'); await mouse('mouseUp', 619, 400); s = await state()
    check(record(s, 'shape:moving').x === 850 && s.revision === '0' && !snapping(s), '取消没有恢复便签或清理吸附')
    await mouse('mouseDown', 950, 400); await mouse('mouseMove', 620, 400); await mouse('mouseUp', 620, 400)
    s = await until(s => s.revision === '1', '距离10保存')
    check(record(s, 'shape:moving').x === 520, '10px边界不应吸附')
    await remember('radial-snap-boundary-cancel')
  }
  async function withoutName() {
    await load('creation', ''); await key('N'); await click(400, 350); await text('Unnamed'); await key('Escape')
    const s = await until(s => s.revision === '1' && !s.textEditing, '无姓名保存')
    check(s.selectedShapes[0].props.textFirstEditedBy === null, '缺少宿主姓名不应读取其他身份')
    await remember('missing-display-name')
  }

  if (stage('新建、署名、一次撤销')) await made()
  if (stage('新建时拖动只移位置')) await draggedWhileMade()
  if (stage('点圆点在旁边新建')) await besideByDot()
  if (stage('拖圆点长出一张')) await dotDragged()
  if (stage('拖圆点时按 Esc、按住 Option 点')) await dotLetGo()
  if (stage('Tab 和 ⌘回车续建')) await goneOnByKeys()
  if (stage('缩小的便签里改字')) await scaled()
  if (stage('从右往左的字')) await rightToLeft()
  if (stage('拖动时吸附')) await snapped()
  if (stage('没有显示名')) await withoutName()
  await writeFile(join(output, 'notes.json'), JSON.stringify({ samples, nativeInput: true }, null, 2))
  return { cases: samples.map(s => s.label), nativeInput: true }
}
