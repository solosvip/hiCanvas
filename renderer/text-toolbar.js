import { Bold, Code, ExternalLink, Highlighter, Italic, Link, List, Trash2 } from 'lucide'
import { textLinkFromInput, normalizeTextLink } from '../model/index.js'
import { isFormatActive, linkTarget, setLink, textFormats, toggleFormat } from './text-formatting.js'
import { placeTextToolbar } from './text-toolbar-position.js'
import { iconFrame } from './icons.js'
import { checkedLanguage, renderWords } from './words.js'
import { renderFault } from './words.js'

const svg = 'http://www.w3.org/2000/svg'
// Lucide's icons (DESIGN.md「图标」, #359), at the bar's icon size.
const icons = { bold: Bold, italic: Italic, code: Code, link: Link, bulletList: List, highlight: Highlighter, visit: ExternalLink, remove: Trash2 }

// Format bar of the text view: it belongs to the text being edited and works on
// that view's live editor. Shown while text is selected and no pointer is down
// in the text; its position follows the selection, also under a moving camera. Its names are in
// `language` (the 界面语言), and again in another one after setLanguage.
export function createTextToolbar(element, { openLink = () => {}, onInputContext, language = 'zh-cn' } = {}) {
  let words = renderWords(checkedLanguage(language)).text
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
    const icon = doc.createElementNS(svg, 'svg')
    for (const [name, value] of Object.entries(iconFrame)) icon.setAttribute(name, value)
    icon.setAttribute('aria-hidden', 'true')
    for (const [tag, attributes] of icons[id]) {
      const part = doc.createElementNS(svg, tag)
      for (const [name, value] of Object.entries(attributes)) part.setAttribute(name, value)
      icon.append(part)
    }
    const node = make('button', { type: 'button', 'data-text-format': id, 'aria-label': label, title: label }, icon)
    node.addEventListener('click', run); return node
  }
  const formats = make('div', { 'data-text-formats': '' })
  const buttons = new Map(textFormats.map(format => {
    const node = button(format.id, words.formats[format.id], () => {
      if (!editor || !editable) return
      if (format.id === 'link') { openPanel(); return }
      if (!editor.view.hasFocus()) editor.view.focus()
      toggleFormat(editor, format.id); refresh()
    })
    // The text keeps the focus; from there every format has a shortcut.
    node.tabIndex = -1; node.title = words.withKeys(words.formats[format.id], keyHint(format.keys))
    node.setAttribute('aria-keyshortcuts', `${isMac ? 'Meta' : 'Control'}+${format.keys}`)
    formats.append(node); return [format.id, node]
  }))
  const input = make('input', {
    type: 'text', inputmode: 'url', autocomplete: 'off', spellcheck: 'false', maxlength: '8192', placeholder: 'example.com',
    'aria-label': words.linkAddress, 'data-text-link-input': '',
  })
  const visit = button('visit', words.visitLink, () => { const url = normalizeTextLink(textLinkFromInput(input.value)); if (url) openLink(url) })
  const remove = button('remove', words.removeLink, () => finishPanel(''))
  const linkRow = make('div', { 'data-text-link-panel': '' }, input, visit, remove)
  const bar = make('div', { 'data-text-toolbar': '', 'data-canvas-input-owner': 'text-tools', role: 'toolbar', 'aria-label': words.toolbar }, formats, linkRow)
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
    input.title = link === null ? words.linkHint : ''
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
    if (![gap, margin].every(Number.isFinite)) throw renderFault('text-tools', 'The text format bar needs the spacing tokens generated from DESIGN.')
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
  // Every name in another language; the bar's size has no words in it, so it stays as it was measured.
  function setLanguage(value) {
    words = renderWords(checkedLanguage(value)).text
    const name = (node, label) => { node.setAttribute('aria-label', label); node.setAttribute('title', label) }
    for (const format of textFormats) {
      const node = buttons.get(format.id), label = words.formats[format.id]
      node.setAttribute('aria-label', label); node.title = words.withKeys(label, keyHint(format.keys))
    }
    name(visit, words.visitLink); name(remove, words.removeLink)
    input.setAttribute('aria-label', words.linkAddress); bar.setAttribute('aria-label', words.toolbar)
    if (input.title) input.title = words.linkHint
  }
  return {
    openPanel, refresh, setLanguage,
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
