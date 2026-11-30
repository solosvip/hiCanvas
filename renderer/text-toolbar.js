import { textLinkFromInput, normalizeTextLink } from '../model/index.js'
import { isFormatActive, linkTarget, setLink, textFormats, toggleFormat } from './text-formatting.js'
import { placeTextToolbar } from './text-toolbar-position.js'

const svg = 'http://www.w3.org/2000/svg'
// Drawn for this project on a square of 16 with strokes of 1.5. Straight lines are
// centred on quarter units, so on a 2x display their edges fall on whole pixels.
const icons = {
  bold: 'M4.25 2.75H8.5a2.5 2.5 0 0 1 0 5H4.25zM4.25 7.75H9.25a2.75 2.75 0 0 1 0 5.5H4.25zM5.25 2.75v10.5',
  italic: 'M6.75 2.75h5.5M3.75 13.25h5.5M9.5 2.75l-3 10.5',
  code: 'M5 4.5 1.5 8 5 11.5M11 4.5 14.5 8 11 11.5M9.25 2.75l-2.5 10.5',
  link: 'M6.75 8.75a3.25 3.25 0 0 0 4.6 0l2-2a3.25 3.25 0 0 0-4.6-4.6l-1 1M9.25 7.25a3.25 3.25 0 0 0-4.6 0l-2 2a3.25 3.25 0 0 0 4.6 4.6l1-1',
  bulletList: [3.25, 7.75, 12.25].map(y => `M6.25 ${y}h8M1.75 ${y - .5}h1v1h-1z`).join(''),
  highlight: 'M10.5 1.75 14 5.25l-6.25 6.25h-3.5V8zM8 4.25 11.5 7.75M2.25 14.25h11.5',
  visit: 'M9.25 2.75h4v4M13.25 2.75 7.75 8.25M11.75 9.25v2.5a1.5 1.5 0 0 1-1.5 1.5h-6a1.5 1.5 0 0 1-1.5-1.5v-6a1.5 1.5 0 0 1 1.5-1.5h2.5',
  remove: 'M2.25 4.25h11.5M5.75 4.25v-1.5a1 1 0 0 1 1-1h2.5a1 1 0 0 1 1 1v1.5M3.75 4.25v8.5a1.5 1.5 0 0 0 1.5 1.5h5.5a1.5 1.5 0 0 0 1.5-1.5v-8.5M6.75 7.25v3.5M9.25 7.25v3.5',
}

// Format bar of the text view: it belongs to the text being edited and works on
// that view's live editor. Shown while text is selected and no pointer is down
// in the text; its position follows the selection, also under a moving camera.
export function createTextToolbar(element, { openLink = () => {}, onInputContext } = {}) {
  const doc = element.ownerDocument, view = doc.defaultView
  let editor = null, textNode = null, editable = true, selecting = false, panel = null, sizes = null
  const make = (tag, attributes = {}, ...children) => {
    const node = doc.createElement(tag)
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value)
    node.append(...children); return node
  }
  const isMac = /mac|iphone|ipad/i.test(view.navigator?.platform || '')
  const keyHint = keys => isMac ? `⌘${keys.replace('Shift+', '⇧')}` : `Ctrl+${keys}`
  function button(id, label, run) {
    const icon = doc.createElementNS(svg, 'svg'), path = doc.createElementNS(svg, 'path')
    icon.setAttribute('viewBox', '0 0 16 16'); icon.setAttribute('aria-hidden', 'true'); path.setAttribute('d', icons[id]); icon.append(path)
    const node = make('button', { type: 'button', 'data-text-format': id, 'aria-label': label, title: label }, icon)
    node.addEventListener('click', run); return node
  }
  const formats = make('div', { 'data-text-formats': '' })
  const buttons = new Map(textFormats.map(format => {
    const node = button(format.id, format.label, () => {
      if (!editor || !editable) return
      if (format.id === 'link') { openPanel(); return }
      if (!editor.view.hasFocus()) editor.view.focus()
      toggleFormat(editor, format.id); refresh()
    })
    // The text keeps the focus; from there every format has a shortcut.
    node.tabIndex = -1; node.title = `${format.label}（${keyHint(format.keys)}）`
    node.setAttribute('aria-keyshortcuts', `${isMac ? 'Meta' : 'Control'}+${format.keys}`)
    formats.append(node); return [format.id, node]
  }))
  const input = make('input', { type: 'text', inputmode: 'url', autocomplete: 'off', spellcheck: 'false', maxlength: '8192', placeholder: 'example.com', 'aria-label': '链接地址', 'data-text-link-input': '' })
  const visit = button('visit', '访问链接', () => { const url = normalizeTextLink(textLinkFromInput(input.value)); if (url) openLink(url) })
  const remove = button('remove', '删除链接', () => finishPanel(''))
  const linkRow = make('div', { 'data-text-link-panel': '' }, input, visit, remove)
  const bar = make('div', { 'data-text-toolbar': '', 'data-canvas-input-owner': 'text-tools', role: 'toolbar', 'aria-label': '文字格式' }, formats, linkRow)
  bar.hidden = true
  linkRow.hidden = true

  // The text being linked stays marked while the focus is in the address.
  function markTarget() {
    const marks = view.CSS?.highlights
    if (!marks || !view.Highlight) return
    if (!panel) { marks.delete('canvas-text-link-target'); return }
    marks.set('canvas-text-link-target', new view.Highlight(rangeOf(panel)))
  }
  function rangeOf({ from, to }) {
    const range = doc.createRange(), start = editor.view.domAtPos(from, 1), end = editor.view.domAtPos(to, -1)
    range.setStart(start.node, start.offset); range.setEnd(end.node, end.offset)
    return range
  }
  function selectionBox() {
    const origin = element.getBoundingClientRect(), { from, to } = panel || editor.state.selection
    // From the first to the last selected letter: a selection of everything
    // would otherwise be as wide as its box.
    let first = null, last = null
    editor.state.doc.nodesBetween(from, to, (node, position) => {
      if (!node.isTextblock) return
      first ??= Math.max(from, position + 1); last = Math.min(to, position + node.nodeSize - 1)
    })
    const box = rangeOf({ from: first ?? from, to: last ?? to }).getBoundingClientRect()
    return { x: box.x - origin.x, y: box.y - origin.y, w: box.width, h: box.height }
  }
  function checkInput() {
    const link = textLinkFromInput(input.value)
    input.setAttribute('aria-invalid', String(link === null))
    input.title = link === null ? '请输入网址、邮箱或电话链接' : ''
    visit.disabled = !link
    return link
  }
  function openPanel() {
    if (!editor || !editable) return
    const target = linkTarget(editor)
    if (!target) return
    panel = target
    input.value = target.href; remove.disabled = !target.href
    checkInput(); refresh()
    if (bar.hidden) { panel = null; refresh(); return }
    input.focus({ preventScroll: true }); input.select()
  }
  function closePanel(focusText) {
    if (!panel) return
    panel = null
    if (focusText) editor.view.focus()
    refresh()
  }
  // Applies the address. One that cannot be a link keeps the panel open, or is
  // dropped when the focus has already gone elsewhere.
  function finishPanel(value, focusText = true) {
    if (!panel || !editor) return
    const link = value === undefined ? checkInput() : value
    if (link === null && focusText) { input.focus({ preventScroll: true }); return }
    const target = panel, changed = link !== null && link !== target.href
    panel = null
    // The text has the focus back before the address disappears, so the focus
    // never falls to the canvas in between.
    if (focusText) editor.view.focus()
    if (changed && editable) setLink(editor, target, link)
    refresh()
  }
  function measure() {
    if (sizes) return sizes
    const style = view.getComputedStyle(bar), value = name => parseFloat(style.getPropertyValue(name))
    const gap = value('--spacing-sm'), margin = value('--spacing-lg')
    if (![gap, margin].every(Number.isFinite)) throw new Error('文字格式栏需要 DESIGN 生成的间距令牌。')
    // Both rows are measured once, independent of which one is showing.
    const shown = [bar.hidden, formats.hidden, linkRow.hidden]
    bar.hidden = formats.hidden = false; linkRow.hidden = true
    const w = bar.offsetWidth, h = bar.offsetHeight
    formats.hidden = true; linkRow.hidden = false
    const panelWidth = bar.offsetWidth;
    [bar.hidden, formats.hidden, linkRow.hidden] = shown
    return sizes = { w, h, panelWidth, gap, margin }
  }
  function refresh() {
    if (!editor) return
    const wanted = editable && (panel || !selecting && !editor.state.selection.empty && !editor.view.composing)
    const size = wanted && measure()
    const place = wanted && placeTextToolbar(selectionBox(), { w: element.clientWidth, h: element.clientHeight }, { ...size, panelWidth: panel ? size.panelWidth : 0, stay: Boolean(panel) })
    if (!place) {
      if (!editable) panel = null
      bar.hidden = true; markTarget(); return
    }
    formats.hidden = Boolean(panel); linkRow.hidden = !panel
    for (const [id, node] of buttons) node.setAttribute('aria-pressed', String(isFormatActive(editor, id)))
    bar.style.transform = `translate(${place.x}px, ${place.y}px)`
    bar.hidden = false
    markTarget()
  }

  const released = () => { if (selecting) { selecting = false; view.setTimeout(refresh) } }
  const pressed = event => { if (event.button === 0) { selecting = true; refresh() } }
  doc.addEventListener('pointerup', released, true)
  doc.addEventListener('pointercancel', released, true)
  // Presses on the bar leave the caret and the selection where they are.
  bar.addEventListener('pointerdown', event => event.stopPropagation())
  bar.addEventListener('mousedown', event => { if (event.target !== input) event.preventDefault() })
  for (const type of ['pointermove', 'pointerup']) bar.addEventListener(type, event => event.stopPropagation())
  bar.addEventListener('focusin', () => onInputContext?.({ owner: 'text-tools' }))
  // Focus moving on applies the address, as the old panel did. Another window
  // coming to the front moves it nowhere and leaves the panel as it is.
  bar.addEventListener('focusout', event => { if (panel && event.relatedTarget && !bar.contains(event.relatedTarget)) finishPanel(undefined, false) })
  input.addEventListener('input', checkInput)
  linkRow.addEventListener('keydown', event => {
    event.stopPropagation()
    if (event.isComposing || event.keyCode === 229) return
    if (event.key === 'Escape') { event.preventDefault(); closePanel(true) }
    else if (event.key === 'Enter' && event.target === input) { event.preventDefault(); finishPanel() }
  })
  return {
    openPanel, refresh,
    attach(nextEditor, node) {
      editor = nextEditor; textNode = node; selecting = false; panel = null
      node.addEventListener('pointerdown', pressed)
      element.append(bar); refresh()
    },
    setEditable(value) { if (editable !== value) { editable = value; refresh() } },
    detach() {
      if (!editor) return
      textNode.removeEventListener('pointerdown', pressed)
      panel = null; markTarget(); editor = textNode = null; editable = true
      bar.hidden = true; bar.remove()
    },
    hasFocus: () => bar.contains(doc.activeElement),
    dispose() { this.detach(); doc.removeEventListener('pointerup', released, true); doc.removeEventListener('pointercancel', released, true) },
  }
}
