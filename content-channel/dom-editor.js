import { contentFault } from './words.js'
// Native legacy observation (Electron 42.5 / Chromium, 2026-11-26): clicking
// a text paragraph adds plaintext-only; tail input + Enter + input produces
// literal "Alpha beta gamma!\nnext". Four Shift+Left keys select "next";
// replacing it yields "Alpha beta gamma!\nedited". Clicking another paragraph
// removes only the temporary editability; pre-existing contenteditable=true /
// spellcheck=true survive. Edit-mode clicks suppress the page button action.
// Shared DOM interaction from Cowart 38bdafeff47374ddbc11b12bddbc4f1f4cf14587; MIT, © 2026 Twox.
const COWART_DOM_EDITOR_STYLE_ID = 'cowart-dom-editor-style'
const COWART_DOM_EDITOR_ACTIVE_ATTRIBUTE = 'data-cowart-dom-editor-active'
const COWART_DOM_EDITOR_HOVER_ATTRIBUTE = 'data-cowart-dom-editor-hover'
const COWART_DOM_EDITOR_SELECTED_ATTRIBUTE = 'data-cowart-dom-editor-selected'
const COWART_DOM_EDITOR_EDITABLE_ATTRIBUTE = 'data-cowart-dom-editor-editable'
const COWART_DOM_EDITOR_ADDED_CONTENTEDITABLE_ATTRIBUTE =
  'data-cowart-dom-editor-added-contenteditable'
function isCowartDomTextElement(element) {
  if (!element || ['HTML', 'BODY', 'SCRIPT', 'STYLE', 'SVG', 'CANVAS', 'IMG', 'VIDEO', 'TEXTAREA'].includes(element.tagName)) {
    return false
  }
  if (!element.textContent?.trim()) return false
  return Array.from(element.childNodes).some(
    (node) => node.nodeType === window.Node.TEXT_NODE && node.textContent?.trim()
  )
}
function cowartDomSelectionTarget(target, iframeDocument) {
  const ElementClass = iframeDocument.defaultView?.Element
  if (!ElementClass || !(target instanceof ElementClass)) return null
  if (target.closest('script, style, link, meta, title, noscript')) return null
  return target.closest('svg') || target
}
function placeCowartDomCaret(iframeDocument, element, clientX, clientY) {
  const selection = iframeDocument.getSelection()
  if (!selection) return
  let range = iframeDocument.caretRangeFromPoint?.(clientX, clientY) || null
  if (!range || !element.contains(range.startContainer)) {
    range = iframeDocument.createRange()
    range.selectNodeContents(element)
    range.collapse(false)
  }
  selection.removeAllRanges()
  selection.addRange(range)
}
function captureCowartDomTextSelection(iframeDocument) {
  const selection = iframeDocument.getSelection()
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null
  return {
    anchorNode: selection.anchorNode,
    anchorOffset: selection.anchorOffset,
    focusNode: selection.focusNode,
    focusOffset: selection.focusOffset,
    ranges: Array.from({ length: selection.rangeCount }, (_, index) =>
      selection.getRangeAt(index).cloneRange()
    )
  }
}
function restoreCowartDomTextSelection(iframeDocument, selectionSnapshot) {
  if (!selectionSnapshot) return false
  const selection = iframeDocument.getSelection()
  if (!selection) return false
  selection.removeAllRanges()
  if (
    typeof selection.setBaseAndExtent === 'function' &&
    selectionSnapshot.anchorNode?.isConnected &&
    selectionSnapshot.focusNode?.isConnected
  ) {
    selection.setBaseAndExtent(
      selectionSnapshot.anchorNode,
      selectionSnapshot.anchorOffset,
      selectionSnapshot.focusNode,
      selectionSnapshot.focusOffset
    )
    return true
  }
  for (const range of selectionSnapshot.ranges) selection.addRange(range)
  return selection.rangeCount > 0 && !selection.isCollapsed
}
// `words` (page-words.js) knows which words are the author's: only those are made editable, and it takes down what is
// written in them. Pressing on words that the page made itself, or trying to take them out of a sentence, is refused:
// the state says so (`refused`) until something else is pressed or written.
function createCowartHtmlDraftDomEditorSession(iframeDocument, { words, onRequestExit, onChange = () => {} }) {
  const style = iframeDocument.createElement('style')
  style.id = COWART_DOM_EDITOR_STYLE_ID
  style.textContent = `
    [${COWART_DOM_EDITOR_HOVER_ATTRIBUTE}]:not([${COWART_DOM_EDITOR_SELECTED_ATTRIBUTE}]) {
      outline: 1px dashed #2f80ed !important;
      outline-offset: 2px !important;
    }
    [${COWART_DOM_EDITOR_SELECTED_ATTRIBUTE}] {
      outline: 2px solid #2f80ed !important;
      outline-offset: 2px !important;
    }
    [${COWART_DOM_EDITOR_EDITABLE_ATTRIBUTE}] {
      cursor: text !important;
    }
  `
  iframeDocument.head?.append(style)
  iframeDocument.documentElement.setAttribute(COWART_DOM_EDITOR_ACTIVE_ATTRIBUTE, 'true')
  let selectedElement = null
  let hoveredElement = null
  let editing = false
  let refused = false
  let writing = 0
  let frozen = []
  let revision = 0
  let savedRevision = 0
  function refuse(value) {
    if (value === refused) return
    refused = value
    onChange(getState())
  }
  function clearHoveredElement() {
    hoveredElement?.removeAttribute(COWART_DOM_EDITOR_HOVER_ATTRIBUTE)
    hoveredElement = null
  }
  function clearSelectedElement() {
    if (!selectedElement) return
    selectedElement.removeAttribute(COWART_DOM_EDITOR_SELECTED_ATTRIBUTE)
    selectedElement.removeAttribute(COWART_DOM_EDITOR_EDITABLE_ATTRIBUTE)
    if (selectedElement.hasAttribute(COWART_DOM_EDITOR_ADDED_CONTENTEDITABLE_ATTRIBUTE)) {
      selectedElement.removeAttribute('contenteditable')
      selectedElement.removeAttribute('spellcheck')
      selectedElement.removeAttribute(COWART_DOM_EDITOR_ADDED_CONTENTEDITABLE_ATTRIBUTE)
    }
    for (const element of frozen) element.removeAttribute('contenteditable')
    frozen = []
    editing = false
    selectedElement = null
  }
  // The part around a place that the author made editable, whole; not what is editable because it is being edited.
  function authorRegion(target) {
    const ours = selectedElement?.hasAttribute(COWART_DOM_EDITOR_ADDED_CONTENTEDITABLE_ATTRIBUTE) && selectedElement.contains(target)
    if (ours || !target.isContentEditable) return null
    while (target.parentElement?.isContentEditable) target = target.parentElement
    return target
  }
  function selectElement(target, event) {
    const textSelection = captureCowartDomTextSelection(iframeDocument)
    const region = authorRegion(target)
    const asked = region || isCowartDomTextElement(target) || target.textContent?.trim() && words.says(target)
    const host = asked ? words.host(target, region) : null
    const element = host ?? target
    if (selectedElement !== element) clearSelectedElement()
    selectedElement = element
    selectedElement.setAttribute(COWART_DOM_EDITOR_SELECTED_ATTRIBUTE, 'true')
    // Also a word in a drawing that the page made; those the author drew are not edited here.
    refuse(Boolean(asked) && !host || event.target !== target && isCowartDomTextElement(event.target) && words.isMade(event.target))
    if (!host) return
    editing = true
    selectedElement.setAttribute(COWART_DOM_EDITOR_EDITABLE_ATTRIBUTE, 'true')
    if (!selectedElement.hasAttribute('contenteditable')) {
      selectedElement.setAttribute('contenteditable', 'plaintext-only')
      selectedElement.setAttribute('spellcheck', 'false')
      selectedElement.setAttribute(COWART_DOM_EDITOR_ADDED_CONTENTEDITABLE_ATTRIBUTE, 'true')
    }
    for (const island of words.islands(selectedElement)) {
      if (island.hasAttribute('contenteditable')) continue
      island.setAttribute('contenteditable', 'false')
      frozen.push(island)
    }
    selectedElement.focus({ preventScroll: true })
    if (!restoreCowartDomTextSelection(iframeDocument, textSelection)) {
      placeCowartDomCaret(iframeDocument, selectedElement, event.clientX, event.clientY)
    }
  }
  function handlePointerOver(event) {
    const nextElement = cowartDomSelectionTarget(event.target, iframeDocument)
    if (!nextElement || nextElement === selectedElement || nextElement === hoveredElement) return
    clearHoveredElement()
    hoveredElement = nextElement
    hoveredElement.setAttribute(COWART_DOM_EDITOR_HOVER_ATTRIBUTE, 'true')
  }
  function handlePointerOut(event) {
    if (hoveredElement && !hoveredElement.contains(event.relatedTarget)) clearHoveredElement()
  }
  function handleClick(event) {
    const element = cowartDomSelectionTarget(event.target, iframeDocument)
    if (!element) return
    event.preventDefault()
    event.stopPropagation()
    event.stopImmediatePropagation()
    clearHoveredElement()
    selectElement(element, event)
  }
  // Before anything typed, deleted or pasted takes effect. One thing a person does, as pasting some lines, can be several
  // of these, all before the first of what came of them is told: what has changed by the later ones is not the page's.
  function handleBeforeInput(event) {
    const isChanged = !writing && words.isChanged(event.target)
    writing ||= iframeDocument.defaultView.setTimeout(() => { writing = 0 })
    if (!editing || !selectedElement.contains(event.target)) return
    const islands = words.islands(selectedElement).filter(island => island.textContent.trim())
    const covers = ({ startContainer, startOffset, endContainer, endOffset }) => {
      const range = iframeDocument.createRange()
      range.setStart(startContainer, startOffset)
      range.setEnd(endContainer, endOffset)
      return islands.some(island => range.collapsed ? island.contains(startContainer) : range.intersectsNode(island))
    }
    // A word being composed cannot be stopped, and goes in as it is.
    const isStale = isChanged && !event.isComposing && !/composition/i.test(event.inputType)
    if (!isStale && !event.getTargetRanges().some(covers)) return
    event.preventDefault()
    if (isStale) clearSelectedElement()
    refuse(true)
  }
  function handleInput(event) {
    if (!words.accept(event.target, event)) return
    refuse(false)
    revision += 1
    onChange(getState())
  }
  function handleKeyDown(event) {
    if (event.key !== 'Escape') return
    event.preventDefault()
    event.stopPropagation()
    onRequestExit()
  }
  function beforeUnload(event) {
    if (revision <= savedRevision) return
    event.preventDefault(); event.returnValue = ''
  }
  // Guard locally: the coalesced parent dirty notification may still be queued
  // when the user closes the page immediately after a keystroke.
  iframeDocument.defaultView.addEventListener('beforeunload', beforeUnload)
  iframeDocument.addEventListener('pointerover', handlePointerOver, true)
  iframeDocument.addEventListener('pointerout', handlePointerOut, true)
  iframeDocument.addEventListener('click', handleClick, true)
  iframeDocument.addEventListener('beforeinput', handleBeforeInput, true)
  iframeDocument.addEventListener('input', handleInput, true)
  iframeDocument.addEventListener('keydown', handleKeyDown, true)
  function dispose() {
    iframeDocument.defaultView.removeEventListener('beforeunload', beforeUnload)
    iframeDocument.removeEventListener('pointerover', handlePointerOver, true)
    iframeDocument.removeEventListener('pointerout', handlePointerOut, true)
    iframeDocument.removeEventListener('click', handleClick, true)
    iframeDocument.removeEventListener('beforeinput', handleBeforeInput, true)
    iframeDocument.removeEventListener('input', handleInput, true)
    iframeDocument.removeEventListener('keydown', handleKeyDown, true)
    clearHoveredElement()
    clearSelectedElement()
    iframeDocument.documentElement.removeAttribute(COWART_DOM_EDITOR_ACTIVE_ATTRIBUTE)
    style.remove()
  }
  function getState() { return { revision, savedRevision, dirty: revision > savedRevision, refused } }
  function acknowledge(targetRevision) {
    if (!Number.isSafeInteger(targetRevision) || targetRevision < savedRevision || targetRevision > revision) {
      throw contentFault('page-edit', 'The revision to save is not valid.')
    }
    savedRevision = targetRevision
    onChange(getState())
    return getState()
  }
  return { dispose, acknowledge, getState }
}
export { createCowartHtmlDraftDomEditorSession }
