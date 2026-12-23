import { Editor } from '@tiptap/core'
import { canvasTextExtensions, showLineHints } from './text-schema.js'
import { lineHintPositions } from './text-line-hints.js'
import { canvasFontStyle, canvasFontFamily } from './font-families.js'
import { getShapeTextLayout, getWordsBox, shapeToPagePoint, createConnectionContext } from './geometry.js'
import { listDigit } from './text.js'
import { colorPaint, framePaint, noteLabelPaint } from './palette.js'
import { measureFrameTitle } from './frame-title-measure.js'
import { createTextToolbar } from './text-toolbar.js'
import { textOutline } from './text-outline.js'
import { checkedLanguage, renderWords } from './words.js'

function textPaint({ type, props }, theme) {
  if (type === 'frame') return framePaint(theme).title
  if (type === 'note') return noteLabelPaint(props, theme)
  return colorPaint({ color: ['geo', 'arrow'].includes(type) ? props.labelColor : props.color }, theme).text
}

// A view owns its live document/selection. update() seeds it only on entry;
// later calls reposition it without setContent, remounting, focus or selection.
// What it is called for screen readers, and its format bar's words, are in `language` (the 界面语言).
export function createTextEditingView(element, store, callbacks = {}, theme = 'light', language = 'zh-cn') {
  const doc = element.ownerDocument
  let words = renderWords(checkedLanguage(language)).text
  // What the text being edited is called: a frame's title, or text on the board.
  const called = kind => kind === 'frame' ? words.editFrameTitle : words.editText
  let current = null, connections = null
  // As on the board: notes and frame titles have none.
  const outline = (shape, zoom) => ['text', 'geo', 'arrow'].includes(shape.type) ? textOutline(theme, zoom) : 'none'
  const toolbar = createTextToolbar(element, { openLink: callbacks.onOpenLink, onInputContext: callbacks.onInputContext, language })
  const stop = store.addHistoryInterceptor(({ changes }) => {
    connections?.applyChanges(changes)
    if (current) queueMicrotask(() => { if (current?.description) update(current.description, current.camera) })
  })
  function close() {
    if (!current) return
    const previous = current; current = null
    const focused = previous.node.contains(doc.activeElement) || toolbar.hasFocus()
    toolbar.detach()
    try { previous.editor?.destroy() }
    finally {
      previous.layer.remove()
      if (focused) { element.focus({ preventScroll: true }); callbacks.onInputContext?.({ owner: 'canvas' }) }
    }
  }
  // Legacy, 2026-11-30 and 12-01 (J04, J05): entered with everything selected, as
  // Mod+A selects it; but by a click on the words, with the caret where it was. Only
  // inside their box, which is all of a text and as wide as its lines in a label.
  // In one empty line there is nothing to select.
  function select({ editor }, pointer) {
    const { view } = editor, { left, top } = element.getBoundingClientRect(), at = pointer && { left: left + pointer.x, top: top + pointer.y }
    const found = at && view.dom.contains(view.root.elementFromPoint(at.left, at.top)) && view.posAtCoords(at)
    if (found || view.state.doc.content.size === 2) return editor.chain().setTextSelection(found ? found.pos : 1)
    return editor.chain().selectAll()
  }
  // The rest of the place of the words belongs to the editing too: pressed there,
  // everything is selected and nothing is dragged (J14-J16).
  function createRoom(view) {
    const room = doc.createElement('div')
    room.dataset.textRoom = ''
    room.addEventListener('mousedown', event => {
      event.preventDefault()
      if (event.button !== 0 || view.editor.view.composing) return
      // The words have the focus back before their selection is made: an open link panel applies its
      // address as the focus leaves it (text-toolbar.js), and a change made before then no longer fits
      // the text. WebKit focuses at once inside TipTap's focus command, Chromium a frame later (#650).
      view.editor.view.focus()
      select(view).focus(null, { scrollIntoView: false }).run()
    })
    view.node.prepend(room)
    return room
  }
  function enter(value) {
    close()
    connections ||= createConnectionContext(store.allRecords())
    const node = doc.createElement(value.kind === 'frame' ? 'input' : 'div')
    node.dataset.canvasTextEditor = ''; node.dataset.canvasInputOwner = 'text-editing'
    node.setAttribute('aria-label', called(value.kind))
    if (value.kind !== 'frame') node.setAttribute('role', 'textbox')
    node.addEventListener('focusin', () => callbacks.onInputContext?.({ owner: 'text-editing' }))
    for (const active of [true, false]) node.addEventListener(active ? 'compositionstart' : 'compositionend', () => callbacks.onInputContext?.({ owner: 'text-editing', isComposing: active }))
    // Native caret/selection/scrolling belongs to the text view; its pointer
    // events must not be captured and translated into canvas gestures. Moves are
    // left to the host, for which the pointer is no longer over the board here.
    // A right press is the board's: it ends the editing (old app, #290, #400). Which presses
    // are right ones the host tells (on a Mac, Control with the main button too).
    const boardPress = callbacks.isBoardPress ?? (event => event.button === 2)
    for (const type of ['pointerdown', 'pointerup']) node.addEventListener(type, event => { if (!boardPress(event)) event.stopPropagation() })
    node.addEventListener('wheel', event => event.stopPropagation())
    // Over the board WebKit gives the words a layer of their own. One that is magnified it draws at 100% first, and they
    // are soft (#878): so the layer is this, which is not, and they are drawn in it as large as they show.
    const layer = doc.createElement('div')
    Object.assign(layer.style, { position: 'absolute', left: 'var(--spacing-none)', top: 'var(--spacing-none)', transform: 'translate3d(0,0,0)' })
    layer.append(node)
    element.append(layer)
    const view = current = { id: value.id, epoch: value.epoch, kind: value.kind, node, layer, editor: null, shape: store.get(value.id) }
    // The lines are read again once composing is over: the editor takes a moment to close it.
    node.addEventListener('compositionend', () => setTimeout(() => { if (current === view && view.description) update(view.description, view.camera) }, 50))
    const selection = editor => ({ from: editor.state.selection.from, to: editor.state.selection.to })
    if (value.kind === 'frame') {
      node.value = value.content; node.placeholder = 'Frame'
      node.addEventListener('input', () => callbacks.onChange?.(node.value))
      node.addEventListener('select', () => callbacks.onSelection?.({ from: node.selectionStart, to: node.selectionEnd }))
      node.focus({ preventScroll: true }); node.select()
    } else {
      let seeded
      const original = structuredClone(value.content)
      try {
        view.editor = new Editor({
          element: node, content: original, extensions: canvasTextExtensions(original, { editLink: toolbar.openPanel }), injectCSS: false, enableContentCheck: true,
          editorProps: { attributes: { spellcheck: 'false', 'aria-label': words.editText }, handleKeyDown: (_view, event) => event.defaultPrevented },
          onUpdate: ({ editor }) => {
            if (current !== view) return
            const content = editor.getJSON()
            callbacks.onChange?.(JSON.stringify(content) === seeded ? structuredClone(original) : content, selection(editor))
          },
          onSelectionUpdate: ({ editor }) => { if (current === view) callbacks.onSelection?.(selection(editor)) },
          // Formats, the selection and where the text ends up all move the bar.
          onTransaction: () => { if (current === view) toolbar.refresh() },
          onContentError: ({ error }) => { throw error },
        })
        seeded = JSON.stringify(view.editor.getJSON())
        view.room = createRoom(view)
        toolbar.attach(view.editor, node)
        queueMicrotask(() => { if (current === view) select(view, value.pointer).focus(null, { scrollIntoView: false }).run() })
      } catch (error) { close(); callbacks.onError?.(error); throw error }
    }
  }
  function update(value, camera) {
    if (!value) { close(); return }
    if (!current || current.id !== value.id || current.epoch !== value.epoch) enter(value)
    const view = current, shape = store.get(value.id) || view.shape
    if (view.editor) {
      if (view.editor.isEditable === Boolean(value.isSaving)) view.editor.setEditable(!value.isSaving, false)
      toolbar.setEditable(!value.isSaving && !value.conflict)
    } else view.node.readOnly = Boolean(value.isSaving)
    if (!shape) return
    view.shape = shape
    view.description = value; view.camera = { ...camera }
    const records = Object.create(null)
    for (let record = shape; record?.typeName === 'shape'; record = store.get(record.parentId)) records[record.id] = record
    const layout = getShapeTextLayout(shape, connections, { zoom: camera.z, titleWidth: shape.type === 'frame' ? measureFrameTitle(shape.props.name) : undefined })
    const geo = shape.type === 'geo', scale = layout.scale || 1
    const originScale = shape.type === 'note' ? scale : 1, start = { x: (geo ? layout.padding : layout.x) * originScale, y: layout.y * originScale }
    const origin = shapeToPagePoint({ store: records }, shape.id, start)
    const angle = Object.values(records).reduce((sum, record) => sum + (record.rotation || 0), 0)
    Object.assign(view.node.style, {
      ...canvasFontStyle(layout.font),
      left: `${(origin.x + camera.x) * camera.z}px`, top: `${(origin.y + camera.y) * camera.z}px`,
      transform: `rotate(${angle}rad) scale(${camera.z * scale})`,
      width: geo ? `${Math.max(1, shape.props.w - layout.padding * 2)}px` : layout.autoSize ? 'max-content' : `${layout.w}px`,
      fontFamily: layout.font ? canvasFontStyle(layout.font).fontFamily : 'system-ui',
      fontSize: `${layout.size}px`, lineHeight: `${layout.lineHeight}px`,
      textAlign: layout.align?.includes('middle') ? 'center' : layout.align?.startsWith('end') ? 'end' : 'start',
      justifyContent: layout.align?.includes('middle') ? 'center' : layout.align?.startsWith('end') ? 'flex-end' : 'flex-start',
      color: textPaint(shape, theme), textShadow: outline(shape, camera.z),
    })
    for (const [name, weight, italic] of [['bold', 700, 'normal'], ['italic', 400, 'italic'], ['bold-italic', 700, 'italic']]) view.node.style.setProperty(`--canvas-text-${name}-axes`, canvasFontStyle(layout.font, weight, italic).fontVariationSettings)
    view.node.style.setProperty('--canvas-text-code-family', canvasFontFamily('mono'))
    view.node.style.setProperty('--canvas-text-digit', `${listDigit(layout.font)}em`)
    const words = view.room && getWordsBox(shape, connections)
    if (view.room) view.room.hidden = !words
    if (words) Object.assign(view.room.style, { left: `${(words.x - start.x) / scale}px`, top: `${(words.y - start.y) / scale}px`, width: `${words.w / scale}px`, height: `${words.h / scale}px` })
    // Label text boxes are only as wide as their text, so lists and right-to-left
    // lines sit where the layout puts them.
    view.node.toggleAttribute('data-fit', Boolean(layout.fit))
    view.node.dataset.textConflict = value.conflict?.type || ''
    // Not while words are being composed: redrawing by their side would end the composing.
    if (view.editor && !view.editor.view.composing) showLineHints(view.editor, lineHintPositions(view.editor.state.doc, layout.lines))
    if (view.editor) toolbar.refresh()
  }
  // Only the ink changes; the document, its selection and focus stay.
  function setTheme(value) {
    theme = value
    if (current?.shape) Object.assign(current.node.style, { color: textPaint(current.shape, theme), textShadow: outline(current.shape, current.camera.z) })
  }
  function setLanguage(value) {
    words = renderWords(checkedLanguage(value)).text
    toolbar.setLanguage(value)
    if (!current) return
    current.node.setAttribute('aria-label', called(current.kind))
    // Through the editor's options, so its own later updates (setEditable) keep the new name.
    const editor = current.editor
    if (!editor || editor.isDestroyed) return
    const { editorProps } = editor.options
    editor.setOptions({ editorProps: { ...editorProps, attributes: { ...editorProps.attributes, 'aria-label': words.editText } } })
  }
  return { update, setTheme, setLanguage, dispose() { stop(); close(); toolbar.dispose() } }
}
