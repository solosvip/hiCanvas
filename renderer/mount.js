import { createElement, Fragment } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { atom } from '@tldraw/state'
import { checkedCamera } from './geometry.js'
import { createScene } from './scene.js'
import { CanvasWorld, drawOnceMore } from './world.js'
import { CanvasOverlays, checkedOverlays } from './overlays.js'
import { CanvasGrid } from './grid.js'
import { CanvasOutlines } from './outlines.js'
import { createTextEditingView } from './text-editing-view.js'
import { textEditingStyle } from './text-editing-style.js'
import { textToolbarStyle } from './text-toolbar-style.js'
import { filmBarStyle } from './film-bar-style.js'
import { createEraserPreview } from './eraser-preview.js'
import { createPictureScale } from './picture-scale.js'
import { ShapeLinks, createShapeLinkState, shapeLinkHitSize } from './shape-links.js'
import { createSharpPages } from './sharp-pages.js'
import { checkedTheme } from './palette.js'
import { ThemeProvider } from './theme.js'
import { TextOutline, nextOutlineBoard } from './text-outline.js'
import { canvasCursorStyle } from './cursors.js'
import { LanguageProvider } from './language.js'
import { checkedLanguage, renderFault } from './words.js'

// The caller owns the Store and input events. Coordinates are CSS pixels
// relative to element's upper-left corner. This mount never writes to the Store.
// `language` is the 界面语言 its words are drawn in (spec #536); setLanguage changes it in place.
// `describe(said, language)` is how the host says what the renderer does not know (language.js).
export function mountCanvasRenderer(element, {
  store, camera, pageId, loadGeneratedFrame, theme = 'light', language = 'zh-cn', reduceMotion = false, textEditing, onVideoInput, onEmbedInput,
  describe = null,
} = {}) {
  if (!element?.ownerDocument || !store?.getStoreSnapshot) throw renderFault('renderer', 'The renderer needs a page element and a model store.')
  if (typeof reduceMotion !== 'boolean') throw renderFault('renderer', 'The reduce-motion preference must be true or false.')
  const view = atom('renderer camera', checkedCamera(camera)), overlays = atom('renderer overlays', checkedOverlays([]))
  const paints = atom('renderer theme', checkedTheme(theme)), spoken = atom('renderer language', checkedLanguage(language))
  const links = createShapeLinkState(() => shapeLinkHitSize(element))
  const eraserPreview = createEraserPreview(store, element.ownerDocument.defaultView.getComputedStyle(element).getPropertyValue('--color-overlay-eraser-preview'))
  const host = element.ownerDocument.createElement('div')
  Object.assign(host.style, { position: 'relative', width: '100%', height: '100%', overflow: 'hidden', background: 'var(--color-canvas-background)', pointerEvents: 'none', textSpacingTrim: 'space-all', textAutospace: 'no-autospace' })
  host.dataset.canvasRenderer = ''
  const board = host.dataset.textOutline = nextOutlineBoard()
  // Marks everything drawn in the element, text editing and its toolbar included.
  element.dataset.canvasTheme = theme
  element.append(host)
  const scene = createScene(store, pageId), root = createRoot(host)
  scene.focusedGroup = atom('renderer focused group', null)
  scene.editingId = atom('renderer editing text', null)
  scene.videoState = atom('renderer video state', null)
  scene.onVideoInput = onVideoInput
  scene.embedInteraction = atom('renderer embed interaction', null)
  scene.heldEmbeds = atom('renderer held embeds', Object.freeze([]))
  scene.onEmbedInput = onEmbedInput
  const sharpPages = scene.sharpPages = createSharpPages(element.ownerDocument.defaultView, () => view.get().z, drawOnceMore)
  scene.eraserPreview = eraserPreview
  const textView = createTextEditingView(element, store, textEditing, theme, language)
  scene.loadGeneratedFrame = loadGeneratedFrame
  scene.reduceMotion = atom('renderer image motion', reduceMotion)
  const pictures = createPictureScale(view, element.ownerDocument.defaultView)
  scene.pictureScale = pictures.scale
  let active = true, editingDescription = null
  function setFocusedGroup(items) {
    const next = items.find(item => item.kind === 'focused-group') || null, { id, bounds } = scene.focusedGroup.get() || {}
    if (id !== next?.id || next && ['x', 'y', 'w', 'h'].some(key => bounds[key] !== next.bounds[key])) scene.focusedGroup.set(next)
  }
  const unmount = () => {
    if (!active) return
    active = false
    sharpPages.stop()
    try { textView.dispose() }
    finally {
      try { flushSync(() => root.unmount()) }
      finally {
        try { pictures.dispose(); scene.eraserPreview.dispose(); scene.dispose() }
        finally { host.remove(); delete element.dataset.canvasTheme; element.style.removeProperty('cursor') }
      }
    }
  }
  try { flushSync(() => root.render(createElement(LanguageProvider, { language: spoken, describe }, createElement(Fragment, null,
    createElement('style', null, textEditingStyle + textToolbarStyle + filmBarStyle),
    createElement('style', null, '[data-canvas-renderer] [contenteditable] { text-spacing-trim: space-all; text-autospace: no-autospace; word-break: normal; overflow-wrap: break-word; white-space: pre-wrap; tab-size: 2; }'),
    createElement(TextOutline, { camera: view, board }),
    createElement(CanvasGrid, { camera: view, overlays }),
    createElement(ThemeProvider, { theme: paints }, createElement(CanvasWorld, { scene, camera: view })),
    createElement(CanvasOutlines, { scene, camera: view, overlays, theme: paints }),
    createElement(CanvasOverlays, { camera: view, overlays, reduceMotion: scene.reduceMotion, pictureScale: scene.pictureScale }),
    createElement(ShapeLinks, { camera: view, links: links.state }))))) }
  catch (error) { unmount(); throw error }
  const assertActive = () => { if (!active) throw renderFault('renderer', 'The renderer has been unmounted.') }
  let cursor = null
  return Object.freeze({
    getCamera() { assertActive(); return { ...view.get() } },
    setCamera(value) {
      assertActive()
      const next = checkedCamera(value), previous = view.get()
      if (next.x !== previous.x || next.y !== previous.y || next.z !== previous.z) {
        view.set(next)
        sharpPages.moved()
      }
      if (editingDescription) textView.update(editingDescription, view.get())
    },
    setTextEditing(value) {
      assertActive()
      if (value && typeof textEditing?.onChange !== 'function') throw renderFault('renderer', 'The text view needs the host’s draft callback.')
      const description = value && structuredClone(value)
      editingDescription = description
      scene.editingId.set(description?.id || null)
      textView.update(description, view.get())
    },
    setVideoInteraction(value) { assertActive(); scene.videoState.set(value) },
    setEmbedInteraction(id) {
      assertActive()
      if (id !== null && typeof id !== 'string') throw renderFault('renderer', 'An embed interaction needs a shape id or null.')
      scene.embedInteraction.set(id)
    },
    // Pages that keep what they loaded until their edit in place is saved (#443).
    setHeldEmbeds(ids) {
      assertActive()
      if (!Array.isArray(ids) || ids.some(id => typeof id !== 'string')) throw renderFault('renderer', 'Held pages need a list of shape ids.')
      scene.heldEmbeds.set(Object.freeze([...ids]))
    },
    setShapeLinks(value) { assertActive(); links.set(value) },
    setOverlays(value) { assertActive(); const next = checkedOverlays(value); scene.eraserPreview.set(next); setFocusedGroup(next); overlays.set(next) },
    setTheme(value) { assertActive(); const next = checkedTheme(value); if (next === paints.get()) return; element.dataset.canvasTheme = next; textView.setTheme(next); paints.set(next) },
    setLanguage(value) {
      assertActive()
      const next = checkedLanguage(value)
      if (next === spoken.get()) return
      textView.setLanguage(next); spoken.set(next)
    },
    setReduceMotion(value) {
      assertActive()
      if (typeof value !== 'boolean') throw renderFault('renderer', 'The reduce-motion preference must be true or false.')
      scene.reduceMotion.set(value)
    },
    // The cursor the interaction says the canvas shows ({ kind, rotation }, #519), on the element
    // the pointer is over: what is drawn inside without a cursor of its own (a film's play bar)
    // shows it too, as on the old board.
    setCursor(value) {
      assertActive()
      const next = canvasCursorStyle(value)
      if (next !== cursor) { cursor = next; element.style.cursor = next }
    },
    unmount
  })
}
