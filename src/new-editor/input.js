// Whether the window is a Mac's (or an iPad's), where Control with the main button is a right press.
export const controlClickIsRight = view => /mac|iphone|ipad/i.test(view?.navigator?.platform ?? '')

// A right press, as the old app takes one (seen 2026-12-04, #400): the right button, or on a Mac
// Control held as the main button goes down. It selects for the menu and drags nothing; on the
// words being edited it is the board's and ends the editing (#290). The renderer asks this too.
export const isRightPress = (event, mac) => event.button === 2 || mac && event.button === 0 && event.ctrlKey && event.pointerType !== 'touch'

// The modifier keys an event was made with, and a wheel's movement in pixels (steps in lines or
// pages turned into pixels against `host`), as the editor takes them; the minimap's input too.
export const modifiers = event => Object.fromEntries(['shiftKey', 'altKey', 'ctrlKey', 'metaKey'].map(key => [key, Boolean(event[key])]))
export function wheelDelta(event, host) {
  const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? host.clientHeight : 1
  return { x: event.deltaX * scale, y: event.deltaY * scale }
}

// Where Backspace takes a letter out. Anywhere else WebKit goes back a page with it when nothing takes it:
// away from the board, with 设置 open and one of its buttons holding the keys (#723).
const writing = 'textarea, [contenteditable]:not([contenteditable="false"]), '
  + 'input:not([type="checkbox"], [type="radio"], [type="range"], [type="file"], [type="button"], [type="submit"])'

// The window's input for the new editor, in the product (#395) and the preview page alike.
// Only host normalization and scheduling live here. Decisions, camera physics
// and tool transitions remain in the window-free interaction module.
// `mac` says whether Control with the main button is a right press (controlClickIsRight).
// `leavesKey`: a key the page leaves to the shell's menu (the Swift shell's ⌘V, ./clipboard.js).
export function attachCanvasInput(host, interaction, { onError = () => {}, mac, leavesKey } = {}) {
  const keys = host.ownerDocument?.defaultView || host
  const document = host.ownerDocument
  const captured = new Set(), asRight = new Set()
  mac ??= controlClickIsRight(keys)
  let lastTime = 0, animation = null, disposed = false, composing = false
  // A window lying open over the board: 设置, the board menu. What was pressed in it without taking the keys (its
  // ground, a form no longer to be used while it is saved) leaves them with the page, not with the board
  // behind it, where Backspace deleted what was selected (#723). So with a list or a menu dropped from a button
  // (a generation panel's models and number of pages, #447): WebKit gives a button no focus on a press, and the
  // Esc meant to shut the list alone was the board's too, which let the frame go and its panel with it (#814).
  const lyingOpen = () => Boolean(document?.querySelector?.('[role="dialog"][aria-modal="true"], [role="dialog"]:popover-open, '
    + '[aria-haspopup="listbox"][aria-expanded="true"], [aria-haspopup="menu"][aria-expanded="true"]'))
  const owner = target => {
    if ((!target || target === document?.body) && lyingOpen()) return { owner: 'menu' }
    if (target?.closest?.('[data-canvas-input-owner="video"], [data-canvas-input-owner="embed"], [data-canvas-input-owner="film"]')) return { owner: 'form' }
    if (target?.closest?.('[data-canvas-input-owner="text-editing"]')) return { owner: 'text-editing' }
    if (target?.closest?.('[data-canvas-input-owner="text-tools"]')) return { owner: 'text-tools' }
    // Canvas-owned controls outside the canvas element (the minimap) keep keys on the canvas.
    if (target?.closest?.('[data-canvas-input-owner="canvas"]')) return { owner: 'canvas' }
    if (target?.closest?.('[role="menu"], [role="listbox"], [role="dialog"], dialog')) return { owner: 'menu' }
    if (target?.closest?.('input, textarea, [contenteditable]:not([contenteditable="false"])')) return { owner: 'form' }
    if (target?.closest?.('select')) return { owner: 'select' }
    if (target?.closest?.('[role="slider"]')) return { owner: 'slider' }
    const control = target?.closest?.('button, a')
    // A button that opens a menu or a list (the generation panel's models, #447): open, its keys are its own.
    if (['menu', 'listbox'].includes(control?.getAttribute('aria-haspopup'))) {
      return { owner: 'menu-trigger', expanded: control.getAttribute('aria-expanded') === 'true' }
    }
    if (target?.closest?.('a')) return { owner: 'anchor' }
    if (target?.closest?.('button')) return { owner: target.closest('[role="toolbar"]') ? 'toolbar-button' : 'button' }
    return { owner: !target || target === document?.body || target === host || host.contains?.(target) ? 'canvas' : 'form' }
  }
  // Whether the focused button's hint shows (#461): an open hint describes its button, which names it
  // (a button's own state marks, a menu's or a toggle's, would hide the hint's).
  const hinting = target => (target?.closest?.('button, a')?.getAttribute('aria-describedby') ?? '').split(/\s+/)
    .some(id => id && document?.getElementById?.(id)?.getAttribute('role') === 'tooltip')
  const reportContext = target => interaction.setInputContext({
    ...owner(target), ownsArrows: Boolean(target?.closest?.('[data-canvas-own-arrows]')), hinting: hinting(target), isComposing: composing,
  })
  const point = event => {
    const box = host.getBoundingClientRect?.() || { left: 0, top: 0 }
    return { x: event.clientX - box.left, y: event.clientY - box.top }
  }
  function wake() {
    if (disposed || animation !== null || !interaction.state.get().needsFrame || !keys.requestAnimationFrame) return
    animation = keys.requestAnimationFrame(time => { animation = null; send({ type: 'frame', time }) })
  }
  // The editor's time never goes back; the event's own goes with it, for judging how quick it was (#747).
  // A press counts from now, when the editor is given it: what waits on it held still (long-press.js) would
  // take the time a stuck page kept it for time it was held, and a click for a drag (#760).
  function send(input) {
    const given = input.type === 'pointer_down' ? keys.performance?.now?.() : undefined
    lastTime = Math.max(lastTime, ...[input.time, given].filter(Number.isFinite))
    let result
    try {
      result = interaction.dispatch({ ...input, time: lastTime, ...(lastTime > input.time && { eventTime: input.time }) })
      Promise.resolve(result).catch(onError)
    } catch (error) { onError(error) }
    wake()
    return result
  }
  // Off the board, or over some interface lying on it. A captured pointer is
  // still dragging whatever it took hold of.
  const leave = event => { if (!captured.size) send({ type: 'pointer_leave', time: event.timeStamp }) }
  // Control on a Mac keeps a press a right one until it is let go, however it moves.
  const right = event => isRightPress(event, mac)
  const buttons = (type, event) => {
    if (type === 'pointer_down' && event.button === 0 && right(event)) asRight.add(event.pointerId)
    if (!asRight.has(event.pointerId)) return { button: event.button, buttons: event.buttons }
    if (['pointer_up', 'pointer_cancel'].includes(type)) asRight.delete(event.pointerId)
    return { button: type === 'pointer_move' ? event.button : 2, buttons: event.buttons && 2 }
  }
  // A right press on the words being edited is the board's: it ends the editing first (#290).
  const onWords = event => event.target?.closest?.('[data-canvas-input-owner="text-editing"]')
  const pointer = type => event => {
    const others = event.target?.closest?.(
      '[data-canvas-input-owner="text-editing"], [data-canvas-input-owner="text-tools"], [data-canvas-input-owner="video"], [data-canvas-input-owner="embed"],'
      + ' [data-canvas-input-owner="film"]')
    if (others && !(type === 'pointer_down' && onWords(event) && right(event))) { if (type === 'pointer_move') leave(event); return }
    if (type === 'pointer_down') {
      if (![0, 1, 2].includes(event.button) || event.pointerType !== 'touch' && captured.size && !captured.has(event.pointerId)) return
      // A middle press pans and leaves the keys with the words being edited, so typing goes on.
      // The old app keeps the editing on but takes the keys away: a letter typed then goes nowhere
      // (seen 2026-12-04, #400; feature list difference).
      if (event.button !== 1 || !interaction.state.get().textEditing) host.focus?.({ preventScroll: true })
      host.setPointerCapture?.(event.pointerId); captured.add(event.pointerId)
    }
    let inputType = type
    if (type === 'pointer_up' && interaction.state.get().creation?.dragFromToolbar && interaction.state.get().mode === 'dragging') {
      const target = host.ownerDocument?.elementFromPoint?.(event.clientX, event.clientY)
      if (target && !host.contains(target)) inputType = 'pointer_cancel'
    }
    event.preventDefault()
    send({
      type: inputType, time: event.timeStamp, ...(Number.isFinite(event.clientX) && { point: point(event) }),
      pointerId: event.pointerId, pointerType: event.pointerType, pressure: event.pressure, ...buttons(type, event), ...modifiers(event),
    })
    if (['pointer_up', 'pointer_cancel'].includes(type) && captured.delete(event.pointerId)) {
      if (host.hasPointerCapture?.(event.pointerId)) host.releasePointerCapture(event.pointerId)
    }
  }
  // The window asks for the board's menu (a right press, Control and a press on a Mac, a long
  // touch), after the press itself (#440): the board's menu, never the browser's. On the words being
  // edited, a video or an embed the board asks nothing, as the old one opens nothing there; on a
  // film's play bar it does, as the old one's (#510).
  const menu = event => {
    const owned = event.target?.closest?.('[data-canvas-input-owner]')
    if (owned && owned.getAttribute?.('data-canvas-input-owner') !== 'film') return
    event.preventDefault()
    send({ type: 'context_menu', time: event.timeStamp, point: point(event), ...modifiers(event) })
  }
  const lost = event => {
    asRight.delete(event.pointerId)
    if (!captured.delete(event.pointerId)) return
    send({ type: 'pointer_cancel', time: event.timeStamp, pointerId: event.pointerId, pointerType: event.pointerType })
  }
  const wheel = event => {
    if (event.target?.closest?.('[data-canvas-input-owner="embed"]')) return
    event.preventDefault()
    send({ type: 'wheel', time: event.timeStamp, point: point(event), delta: wheelDelta(event, host), ...modifiers(event) })
  }
  const key = type => event => {
    reportContext(event.target)
    if (type === 'key_down' && event.key === 'Backspace' && !event.target?.closest?.(writing)) event.preventDefault()
    if (type === 'key_down' && leavesKey?.(event)) return
    const name = event.code?.startsWith('Digit') && event.shiftKey ? event.code.slice(5) : event.key
    const result = send({ type, time: event.timeStamp, key: name, code: event.code, repeat: event.repeat, isComposing: event.isComposing, keyCode: event.keyCode, ...modifiers(event) })
    if (result) event.preventDefault()
  }
  const blur = () => {
    for (const id of captured) {
      if (host.hasPointerCapture?.(id)) host.releasePointerCapture(id)
      send({ type: 'pointer_cancel', time: 0, pointerId: id })
    }
    captured.clear(); asRight.clear(); composing = false; interaction.setInputContext({ owner: 'form' })
  }
  const focus = event => reportContext(event.target === keys ? document?.activeElement || host : event.target)
  const focusout = event => reportContext(event.relatedTarget || document?.body)
  const composition = active => event => { composing = active; reportContext(event.target) }
  const resize = () => { if (host.clientWidth && host.clientHeight) interaction.setViewport({ w: host.clientWidth, h: host.clientHeight }) }
  const outside = event => {
    if (!interaction.state.get().interactingEmbedId || host.contains(event.target) || event.target?.closest?.('[data-embed-action="finish-interaction"]')) return
    interaction.embed({ type: 'finish-interaction' })
  }
  const pointerListeners = {
    pointerdown: pointer('pointer_down'), pointermove: pointer('pointer_move'), pointerup: pointer('pointer_up'), pointercancel: pointer('pointer_cancel'),
    contextmenu: menu, pointerleave: leave, lostpointercapture: lost,
  }
  const keyListeners = { keydown: key('key_down'), keyup: key('key_up'), focus, focusin: focus, focusout, compositionstart: composition(true), compositionend: composition(false), blur, resize }
  for (const [type, listener] of Object.entries(pointerListeners)) host.addEventListener(type, listener)
  for (const [type, listener] of Object.entries(keyListeners)) keys.addEventListener(type, listener, { capture: type.startsWith('key') })
  keys.addEventListener('pointerdown', outside, { capture: true })
  host.addEventListener('wheel', wheel, { passive: false }); resize(); reportContext(document?.activeElement || host)
  return {
    wake,
    dispatch: send,
    // A right press on a tool takes nothing out of the toolbar.
    beginToolDrag(event, options) {
      if (right(event)) return
      interaction.beginToolDrag(options)
      pointer('pointer_down')(event)
    },
    navigate(action, anchor, time) {
      // Buttons and rAF share this host clock. A rAF timestamp can precede an
      // event dispatched earlier in that frame; normalize both in one place.
      lastTime = Math.max(lastTime, time); interaction.navigate(action, anchor, lastTime); wake()
    },
    getCamera: () => ({ ...interaction.state.get().camera }),
    resetCamera(camera) { interaction.setCamera(camera) },
    dispose() {
      if (disposed) return
      blur(); disposed = true
      if (animation !== null) keys.cancelAnimationFrame?.(animation)
      for (const [type, listener] of Object.entries(pointerListeners)) host.removeEventListener(type, listener)
      for (const [type, listener] of Object.entries(keyListeners)) keys.removeEventListener(type, listener, { capture: type.startsWith('key') })
      host.removeEventListener('wheel', wheel)
      keys.removeEventListener('pointerdown', outside, { capture: true })
    },
  }
}
