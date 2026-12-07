import { matchesCanvasShortcut } from './shortcuts.js'
import { atom } from '@tldraw/state'
import { checkedCamera, createSpatialIndex, screenToCanvas } from '../../renderer/geometry.js'
import { normalizeInput } from './input.js'
import { createSelectionTool } from './select.js'
import { createSelectionFrame } from './selection-frame.js'
import { checkedHandleMetrics } from './selection-handles.js'
import { createSelectionChrome, selectionChrome } from './selection-chrome.js'
import { createHints } from './hints.js'
import { createSelectionTargets } from './targets.js'
import { createPicking } from './pick.js'
import { createSelectionNavigation } from './selection-navigation.js'
import { createSelectionShortcuts } from './selection-shortcuts.js'
import { createAnnouncements } from './announcements.js'
import { createSelectionActions } from './selection-actions.js'
import { createClipboardActions } from './clipboard.js'
import { createDuplicateMemory } from './duplicate-memory.js'
import { followGrouping } from './grouping-history.js'
import { createHandTool } from './camera-pan.js'
import { createCameraContent } from './camera-content.js'
import { createCameraNavigation } from './camera-navigation.js'
import { checkedViewport } from './camera-math.js'
import { createMinimapInteraction } from './minimap.js'
import { checkedInputContext, createKeyboardInput } from './keyboard-input.js'
import { createImageCrop } from './image-crop.js'
import { createClickCounter } from './click-count.js'
import { createDrawTool, createHighlightTool } from './draw.js'
import { createDrawShortcuts } from './draw-shortcuts.js'
import { createEraserTool } from './eraser.js'
import { createLaserTool } from './laser.js'
import { createGeoTool } from './create-geo.js'
import { createFrameTool } from './create-frame.js'
import { createCreationControls } from './creation-controls.js'
import { createAiImageTool } from './create-ai-image.js'
import { createAiDraftTool } from './create-ai-draft.js'
import { createAiFilmTool } from './create-ai-film.js'
import { createAiSlidesTool } from './create-ai-slides.js'
import { creationToolIds } from './creation-presets.js'
import { createTextEditing } from './text-editing.js'
import { createTextTool } from './create-text.js'
import { createAnnotationTool } from './create-annotation.js'
import { createTextInput } from './text-input.js'
import { createDoubleClick } from './double-click.js'
import { createTextLinks } from './text-links.js'
import { createArrowTool, createLineTool } from './create-connection.js'
import { createConnectionEditing } from './connection-editing.js'
import { hoveredPoint, isTouch } from './point-handles.js'
import { createNoteTool } from './create-note.js'
import { createNoteEditing } from './note-editing.js'
import { createThemeSession } from './theme.js'
import { createToolbarButtons } from './toolbar-buttons.js'
import { createSnapping } from './snapping.js'
import { createVideoInteraction } from './video.js'
import { createImageAlt } from './image-alt.js'
import { createStyleSession } from './style-session.js'
import { createAiFrameSize } from './ai-frame-size.js'
import { createEmbedEditing } from './embeds.js'
import { mediaImportWaits } from './media-import.js'
import { createShapeLinkEditing } from './shape-links.js'
import { createBookmarkEditing } from './bookmarks.js'
import { createFlatten } from './flatten.js'
import { createLongPress } from './long-press.js'
import { createPreferences } from './preferences.js'
import { createDialogs } from './dialogs.js'
import { createContextMenu } from './context-menu.js'
import { describeMediaToolbar } from './media-toolbar.js'
import { describeGenerationPanel, setFilmOptions } from './generation-panel.js'
import { describeSlidesShow } from './slides-show.js'
import { editError, editFault } from '../words.js'

const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b)
const sameList = (a, b) => a.length === b.length && a.every((item, i) => same(item, b[i]))
const seal = overlay => Object.freeze({ ...overlay, bounds: Object.freeze({ ...overlay.bounds }), ...(overlay.handles && { handles: Object.freeze(overlay.handles.map(h => Object.freeze(h))) }) })

// Input contract: every event has time (monotonic host milliseconds) and modifier
// booleans. Pointer events carry CSS host-relative point, pointerId/type, pressure,
// button/buttons; key events carry key/code/repeat/isComposing and optional IME
// keyCode 229; wheel carries CSS-pixel delta. Hosts report inputContext with the
// setter on focus/composition changes; keyboard-input decides which keys reach tools.
// Products choose allowed tools from this registry; tool state never enters the
// document Store. Future tools get the same normalized input and context.
export const canvasToolRegistry = Object.freeze({ select: createSelectionTool, hand: createHandTool, text: createTextTool, annotation: createAnnotationTool, note: createNoteTool, line: createLineTool, arrow: createArrowTool, draw: createDrawTool, highlight: createHighlightTool, eraser: createEraserTool, laser: createLaserTool, geo: createGeoTool, frame: createFrameTool, 'ai-image': createAiImageTool, 'ai-draft': createAiDraftTool, 'ai-film': createAiFilmTool, 'ai-slides': createAiSlidesTool })

// Optional handleMetrics are screen CSS pixels: cornerHit/edgeHit are
// half-extents, rotationOffset is per-axis, rotationRadius is a radius.
// Hosts may supply design tokens; the engine validates and copies the values.
export function createCanvasInteraction({
  session, camera, pageId, toolIds = ['select', 'hand'], viewport, inputDevice = null, invertZoom = false, reduceMotion = false, theme,
  edgeScrolling = true, handleMetrics, shortcutsEnabled = true, inputContext, measureFrameTitle, controlPointSnapping = false, snapping = {},
  snapModifier = 'meta', displayName = null, clipboard: clipboardPort, output, flatten: flattenPort, boardId = '', onRequestFocus, openLink,
  bookmarkMetadata, chooseMedia,
}) {
  const registered = toolIds.length && toolIds.every(id => Object.hasOwn(canvasToolRegistry, id))
  if (!session?.store || !registered) throw editFault('The interaction needs a runtime and registered tools.', 'interaction')
  const metrics = checkedHandleMetrics(handleMetrics)
  if (typeof controlPointSnapping !== 'boolean') throw editFault('Control point snapping must be true or false.', 'interaction')
  let countClicks = createClickCounter()
  const initial = session.store.allRecords(), activePage = pageId || initial.find(r => r.typeName === 'page')?.id
  const index = createSpatialIndex(initial, activePage), targets = createSelectionTargets(index, activePage, initial)
  const duplicates = createDuplicateMemory(index)
  const announcements = createAnnouncements({ session, targets, read, change })
  const content = createCameraContent(initial, index, activePage), selection = createSelectionFrame(initial, index), chromes = createSelectionChrome({ index, selection }), hints = createHints({ index, targets, selection })
  const state = atom('canvas interaction', Object.freeze({ toolId: toolIds[0], focusedGroupId: activePage, isWrapMode: false, isPenMode: false, selectedIds: Object.freeze([]), selectionRotation: null, hoveredId: null, bindingTargetId: null, bindingPlaces: null, dropFrameId: null, isCoarsePointer: false, handleCursor: null, cursorRotation: 0, marquee: null, scribble: null, textEditing: null, interactingVideoId: null, interactingEmbedId: null, videoPlayback: Object.freeze({}), camera: Object.freeze(checkedCamera(camera)), mode: 'idle', viewport: checkedViewport(viewport), contentOffscreen: false, edgeScrolling: Boolean(edgeScrolling), needsFrame: false, temporaryTool: null, inputContext: checkedInputContext(inputContext), shortcutsEnabled: Boolean(shortcutsEnabled), overlays: Object.freeze([]), lastError: null, lastNotice: null }))
  let disposed = false, tool, laserTool, switchingTool = false, navigation, minimap, keyboard, cropTool, connectionEditing, noteEditing, videoInput, imageAlt, embeds, bookmarks, aiFrameSize, selectionKeys, actions, snaps, clipboard, flatten, lastTime = -Infinity
  // revision counts document changes; checked is the last one the selection was
  // filtered at. pointer is the last pointer input over the board, hovered
  // what the object under it was last looked up with.
  let revision = 0, checked = -1, pointer = null, hovered = null
  const longPress = createLongPress()
  function read() { return state.get() }
  function change(patch = {}) {
    if (disposed) return
    const previous = read(), next = { ...previous, ...patch }
    if (next.creation && next.styles) next.creation = Object.freeze({ ...next.creation, geo: next.styles.next.geo })
    next.erasingIds = Object.freeze([...(next.erasingIds || [])])
    next.eraser = next.eraser ? Object.freeze({ ...next.eraser, ids: Object.freeze([...next.eraser.ids]), points: Object.freeze(next.eraser.points.map(p => Object.freeze({ ...p }))), bounds: Object.freeze({ ...next.eraser.bounds }) }) : null
    if (Object.hasOwn(patch, 'lastError')) next.lastNotice = null
    if (patch.lastNotice && !patch.lastError) { next.lastNotice = patch.lastNotice; next.lastError = null }
    next.laserTrails = Object.freeze((next.laserTrails || []).map(s => Object.freeze({ ...s, points: Object.freeze(s.points.map(p => Object.freeze({ ...p }))), bounds: Object.freeze({ ...s.bounds }) })))
    if (snaps) next.snappingPreferences = snaps.preferences()
    next.focusedGroupId = targets.validScope(next.focusedGroupId)
    // The same list while it holds the same ids: thousands of them are neither
    // filtered nor compared again on every step of the pointer or the camera.
    // What the right press chose for the menu may be locked (#482): it stays chosen while the menu
    // is open, or shut to run one of its rows, until the selection is set otherwise. Only outlined.
    const keepsChoice = Boolean(previous.menuChoice && (next.contextMenu || !Object.hasOwn(patch, 'selectedIds')))
    next.menuChoice = Object.hasOwn(patch, 'menuChoice') ? Boolean(patch.menuChoice) : keepsChoice
    if (next.selectedIds !== previous.selectedIds || revision !== checked || next.menuChoice !== previous.menuChoice) {
      const ids = [...next.selectedIds].filter(id => targets.isSelectable(id) || next.menuChoice && targets.isShownTarget(id))
      next.selectedIds = sameList(ids, previous.selectedIds) ? previous.selectedIds : Object.freeze(ids)
      next.selectionLocked = ids.some(id => !targets.isSelectable(id))
      checked = revision
    }
    flatten?.sync(next)
    next.aiFrameSizeEditing = aiFrameSize?.sync(next) || null
    duplicates.selectionChanged(next.selectedIds)
    next.announcement = announcements.sync(next, previous)
    if (next.selectedIds !== previous.selectedIds && !Object.hasOwn(patch, 'selectionRotation')) next.selectionRotation = null
    if (next.hoveredId && !targets.isSelectable(next.hoveredId)) next.hoveredId = null
    if (next.bindingTargetId && (next.toolId !== previous.toolId || !targets.isHoldable(next.bindingTargetId))) next.bindingTargetId = null
    if (!next.bindingTargetId) next.bindingPlaces = null
    if (next.mode !== 'dragging') next.dropFrameId = null
    if (next.interactingVideoId && (next.toolId !== 'select' || !next.selectedIds.includes(next.interactingVideoId) || !targets.isSelectable(next.interactingVideoId) || session.store.get(next.interactingVideoId)?.type !== 'video')) next.interactingVideoId = null
    next.interactingEmbedId = embeds?.sync(next, patch) || null
    if (next.interactingEmbedId) next.interactingVideoId = null
    if (next.imageAltEditing && (next.toolId !== 'select' || next.selectedIds.length !== 1 || next.selectedIds[0] !== next.imageAltEditing.id || !targets.isSelectable(next.imageAltEditing.id))) next.imageAltEditing = null
    if (next.camera !== previous.camera) {
      const { x, y, z } = previous.camera, camera = checkedCamera(next.camera)
      next.camera = camera.x === x && camera.y === y && camera.z === z ? previous.camera : Object.freeze(camera)
    }
    next.contentOffscreen = content.offscreen(next.camera, next.viewport)
    next.hasContent = Boolean(content.bounds())
    next.minimap = minimap?.describe(next) || null
    next.needsFrame = Boolean(next.needsFrame || tool?.needsFrame || laserTool?.needsFrame || connectionEditing?.needsFrame || longPress.waiting)
    next.scribble = next.scribble && Object.freeze({ ...next.scribble, bounds: Object.freeze({ ...next.scribble.bounds }), points: Object.freeze(next.scribble.points.map(p => Object.freeze({ ...p }))) })
    next.marquee = next.marquee && Object.freeze({ ...next.marquee })
    if (next.croppingId && !targets.isSelectable(next.croppingId)) { next.croppingId = null; next.mode = 'idle'; next.handleCursor = null }
    // Panning or a new camera ends what the tool was doing, not the crop (#301).
    else if (next.croppingId && next.mode === 'idle') next.mode = 'cropping'
    next.cropZoom = next.croppingId ? cropTool?.zoom(next.croppingId) || 0 : 0
    const chrome = selectionChrome(next, tool?.handlePressed), box = chromes.box(next, chrome, revision), overlays = []
    // Whatever moved, the board or an object, what is under a resting pointer is
    // what is hovered, or what an arrow would hold on to. Gestures keep theirs until
    // they end.
    const basis = pointer && (chrome.hover || next.toolId === 'arrow') && next.mode === 'idle' ? [revision, next.camera, next.selectedIds, next.focusedGroupId, next.toolId, pointer.altKey, pointer.ctrlKey, pointer.metaKey] : null
    if (basis && !['hoveredId', 'bindingTargetId'].some(key => Object.hasOwn(patch, key)) && !basis.every((value, i) => value === hovered?.[i])) {
      const under = tool?.hoverAt?.({ ...pointer, time: lastTime }, next, box)
      next.hoveredId = under?.hoveredId ?? null; next.bindingTargetId = under?.bindingTargetId ?? null; next.bindingPlaces = under?.bindingPlaces ?? null
    }
    hovered = basis
    const crop = next.croppingId && cropTool?.describe(next), outline = chromes.outline(next, chrome, revision)
    const points = chrome.handles && connectionEditing?.describe(next, pointer) || noteEditing?.describe(next, pointer)
    if (points) overlays.push(points)
    const hint = hints.describe(next, Boolean(connectionEditing?.pressed)), focused = hints.focused(next, revision)
    overlays.push(...(snaps?.describe() || []))
    if (next.marquee) overlays.push({ kind: 'marquee', bounds: next.marquee })
    if (next.scribble) overlays.push(next.scribble)
    if (next.eraser) overlays.push(next.eraser)
    overlays.push(...next.laserTrails)
    next.overlays = Object.freeze([...(crop ? [seal(crop)] : box ? [box] : []), ...(outline ? [outline] : []), ...(hint ? [hint] : []), ...(focused ? [focused] : []), ...overlays.map(seal)])
    if (Object.keys(next).some(key => key === 'overlays' ? !sameList(next.overlays, previous.overlays) : !same(next[key], previous[key]))) state.set(Object.freeze(next))
    bookmarks?.pulse()
  }
  function report({ code, message, wording }) { change({ lastError: Object.freeze({ code: code || 'interaction', message, ...wording && { wording } }) }) }
  function cancelTool() {
    // Context loss cancels real and comma pointers together. Recreate the shared counter so neither a previous click nor an unreleased press leaks.
    countClicks = createClickCounter(); clipboard?.cancel(); actions?.cancel(); selectionKeys?.cancel(); connectionEditing?.cancel(); noteEditing?.cancel(); snaps?.clear(); longPress.cancel()
    if (switchingTool && tool === laserTool) laserTool.leave(Math.max(0, lastTime))
    else tool?.cancel()
  }
  const makeTool = id => id === 'laser' ? laserTool ||= canvasToolRegistry[id](context) : canvasToolRegistry[id](context)
  function setTool(id) {
    if (!toolIds.includes(id)) throw editFault('That tool is not open in this product.', 'interaction')
    if (id === 'laser' && tool === laserTool) return tool
    switchingTool = true
    try {
      aiFrameSize?.cancel(); imageAlt?.cancel(); videoInput?.finish(); keyboard?.cancel(); minimap?.cancel(); navigation?.cancel(); cropTool?.finish(); cancelTool(); tool = makeTool(id); change({ toolId: id, handleCursor: null })
    } finally { switchingTool = false }
    creation.toolChanged(id)
    return tool
  }
  const context = { session, index, targets, selection, duplicates, output, handleMetrics: metrics, controlPointSnapping, snapModifier, displayName, read, change, report, measureFrameTitle, pageId: activePage, returnToSelect: () => { if (!disposed && toolIds.includes('select')) setTool('select') } }
  const pick = context.pick = createPicking(context)
  snaps = createSnapping(context, snapping); context.snapping = snaps
  const themes = createThemeSession(context, theme)
  context.textLinks = createTextLinks({ ...context, openLink })
  const creation = createCreationControls({ read, change, switchTool: setTool, canUseTool: id => toolIds.includes(id), setGeo: geo => styles.setCreationGeo(geo) })
  context.creation = creation
  const setSnapping = patch => {
    snaps.setPreferences(patch)
    try {
      if (!session.state.get().isSubmitting) { connectionEditing.refreshSnapping(); tool.refreshSnapping?.() }
    } catch (error) { cancelTool(); report(error); throw error }
    change()
  }
  const setEdgeScrolling = enabled => { change({ edgeScrolling: Boolean(enabled) }); navigation.finishFrame() }
  // Turning 专注模式 on closes the interface's dialog, as the old one's (H16, #459).
  const dialogs = createDialogs({ read, change })
  const contextMenu = createContextMenu({ read, change, selection, store: session.store, canRun: id => actions.available(id) })
  const preferences = createPreferences({ read, change: patch => { change(patch); if (patch.focusMode) dialogs.set(null) }, keep: {
    snapping: setSnapping, creation: patch => creation.setOptions(patch), theme: patch => themes.set(patch),
    keyboard: ({ enabled }) => keyboard.shortcuts(enabled), edge: ({ enabled }) => setEdgeScrolling(enabled),
  } }, { inputDevice, invertZoom, reduceMotion })
  // Choosing pictures or videos is the host's; it waits while an import is under way (#400).
  const openMedia = () => { if (!chooseMedia || mediaImportWaits(read())) return false; chooseMedia(); return true }
  const toolbarButtons = createToolbarButtons({ creation, openMedia })
  cropTool = createImageCrop(context, onRequestFocus)
  navigation = createCameraNavigation({
    session, read, change, content, cancelTool: () => { cancelTool(); cropTool.cancel() },
    setTool: id => { if (!toolIds.includes(id)) return false; setTool(id); return true },
  })
  minimap = createMinimapInteraction({ session, read, change, content, navigation })
  context.navigation = navigation
  const prepareText = () => { cancelTool(); cropTool.cancel(); navigation.cancel() }
  context.creationStyles = type => styles.creation(type)
  const textEditing = createTextEditing({ ...context, prepare: prepareText, inputContext: value => keyboard.context(value), setStyles: (patch, ids) => styles.set(patch, ids), stylesCommitted: patch => styles.adopt(patch) })
  context.textEditing = textEditing
  const styles = createStyleSession({ ...context, textEditing })
  aiFrameSize = createAiFrameSize(context)
  noteEditing = createNoteEditing(context, textEditing)
  connectionEditing = createConnectionEditing(context); context.connections = connectionEditing
  // The point of a connection or a note the pointer is at, if there are any.
  context.pointAt = input => { const { camera, overlays } = read(), item = overlays.find(o => ['connection', 'note'].includes(o.kind)); return item ? hoveredPoint(item.handles, input, camera, metrics) : null }
  context.crop = cropTool
  // Pressed with Command on a point, and dragged: that point's press brushes instead.
  context.brushFrom = (press, input) => { tool.brush(press); tool.dispatch(input) }
  // Dragged from the dot of a note: a new note is made and dragged on (#292).
  context.carryFrom = (press, input, commands, id) => { tool.carry(press, commands, id); tool.dispatch(input) }
  videoInput = createVideoInteraction({ ...context, prepare: prepareText }); context.video = videoInput
  imageAlt = createImageAlt({ ...context, prepare: prepareText })
  bookmarks = createBookmarkEditing({ ...context, boardId, prepare: prepareText }, bookmarkMetadata)
  context.bookmarks = bookmarks
  change({ bookmarkJobs: Object.freeze([]), bookmarkEditing: null })
  embeds = createEmbedEditing({ ...context, prepare: prepareText }); context.embeds = embeds
  const links = createShapeLinkEditing({ ...context, initial, prepare: prepareText })
  const textInput = createTextInput({ ...context, replay: dispatchCore }, textEditing)
  const selectionNavigation = createSelectionNavigation(context)
  context.select = selectionNavigation.run
  context.doubleClick = createDoubleClick({ ...context, canCreate: () => toolIds.includes('text') })
  clipboard = createClipboardActions({ ...context, boardId }, clipboardPort); context.clipboard = clipboard
  flatten = createFlatten(context, flattenPort)
  change({ pasteAtCursor: false, clipboardBusy: false })
  selectionKeys = createSelectionShortcuts(context)
  actions = createSelectionActions(context)
  const drawKeys = createDrawShortcuts({ toolIds, setTool })
  tool = makeTool(read().toolId)
  creation.toolChanged(read().toolId)
  keyboard = createKeyboardInput({ read, change, releaseKeys: () => { cancelTool(); navigation.releaseKeys() },
    releaseKey: key => tool.releaseKey?.(key),
    cancelPointer: () => { cancelTool(); cropTool.cancel(); minimap.cancel(); navigation.cancelPan() }, dispatchPointer: dispatchCore,
    isBusy: () => session.state.get().isGestureActive || session.state.get().isSubmitting })
  const stop = session.store.addHistoryInterceptor(({ changes }) => {
    const checkBasis = !session.state.get().isGestureActive && read().selectionRotation !== null
    const before = checkBasis && selection.expected(read().selectedIds)
    index.applyChanges(changes); targets.apply(changes); content.apply(changes); selection.apply(changes); revision++
    links.applyChanges(changes)
    connectionEditing.applyChanges(changes); videoInput.applyChanges(changes); embeds.applyChanges(changes); bookmarks.applyChanges(); tool?.applyChanges?.(changes)
    const after = checkBasis && selection.expected(read().selectedIds)
    const affected = checkBasis && [...Object.keys(changes.added), ...Object.keys(changes.updated), ...Object.keys(changes.removed)].some(id => before.has(id) || after.has(id))
    change(!session.state.get().isGestureActive && affected ? { selectionRotation: null } : {})
  })
  change()
  function assertActive() { if (disposed) throw editError('interaction.closed', [], { code: 'interaction' }) }
  // Undo or redo, by ⌘Z and ⇧⌘Z or by a button (#439): the selection follows what came back (copies, groups #460).
  function stepHistory(direction) {
    const selected = [...read().selectedIds]
    return session[direction]().then(result => {
      const ids = duplicates.followHistory(result.changes, selected) ?? followGrouping(result.changes)
      change({ lastError: null, ...(ids && { selectedIds: ids }) })
      return result
    }, error => {
      // Nothing left to undo or redo: nothing happens, as in the old app (#415).
      if (error.code === 'history-empty') return null
      report(error)
      throw error
    })
  }
  function dispatchCore(input) {
    // Laser tails own no editing gesture and continue while other tools save.
    if (input.type === 'frame' && laserTool?.needsFrame) laserTool.frame(input.time)
    // History rejection must preserve the active editing gesture. Runtime owns busy/conflict checks; never route its rejection through tool.cancel.
    if (matchesCanvasShortcut('history', input)) return stepHistory(input.shiftKey ? 'redo' : 'undo')
    // A preference owns no gesture and no transaction, so it never waits for one.
    if (themes.handle(input) || preferences.handle(input) || dialogs.handle(input) || contextMenu.handle(input)) return true
    if (session.state.get().isSubmitting) {
      // Laser owns no document gesture: a pending undo must not swallow its physical release/cancel, leaving a permanently held session overlay.
      if (tool === laserTool && (['pointer_up', 'pointer_cancel'].includes(input.type) || input.type === 'key_down' && matchesCanvasShortcut('escape', input))) return tool.dispatch(input)
      if (input.type === 'frame') navigation.finishFrame()
      return
    }
    // Held still for half a second with the select tool, a press is dragged as if moved (#299).
    if (input.type === 'frame' && longPress.due(input.time)) dispatchCore({ ...pointer, type: 'pointer_move', time: input.time, longPress: true })
    // Count only input that reaches the canvas: a rejected click must not prime a later double click (#139). The minimap keeps native dblclick.
    input = countClicks(input)
    if (embeds.handle(input)) return true
    // ⌘U: the host lets the user choose pictures or videos (old app, #400), once nothing else is under way.
    if (matchesCanvasShortcut('media-choose', input) && openMedia()) return true
    // Physical-pointer Escape cancels through tool.dispatch below; clear its
    // click sequence too, before a later ordinary click can become click #2.
    if (input.type === 'key_down' && matchesCanvasShortcut('escape', input)) countClicks = createClickCounter()
    if (minimap.handle(input)) { navigation.finishFrame(); return input.type.startsWith('key_') ? true : undefined }
    if (noteEditing.candidate(input)) {
      const routed = navigation.handle(input)
      if (routed.handled && !routed.replay && input.type !== 'frame') { noteEditing.cancel(); navigation.finishFrame(); return true }
      const noted = noteEditing.handle(routed.replay || input)
      if (noted.handled) { navigation.finishFrame(); return noted.result ?? true }
    }
    const connectionTarget = connectionEditing.candidate(input)
    if (connectionTarget) {
      // Keep camera ownership/edge replay before connection previews, while
      // consuming endpoint double-clicks before the shared text input path.
      const routed = navigation.handle(input)
      const connected = routed.handled && !routed.replay && input.type !== 'frame' ? { handled: true } : connectionEditing.handle(routed.replay || input, connectionTarget)
      if (connected.handled) { navigation.finishFrame(); return connected.result ?? (input.type.startsWith('key_') ? true : undefined) }
    }
    const edited = textInput.handle(input)
    if (edited.handled) { navigation.finishFrame(); return edited.result ?? true }
    const flattened = flatten.handle(input)
    if (flattened.handled) { navigation.finishFrame(); return flattened.result }
    const styled = styles.handle(input)
    if (styled.handled) { navigation.finishFrame(); return styled.result }
    const acted = actions.handle(input)
    if (acted.handled) { navigation.finishFrame(); return acted.result ?? true }
    // Native legacy: idle draw/highlight Escape leaves the tool and retains selection. Active Escape continues to cancel only the current stroke.
    if (input.type === 'key_down' && matchesCanvasShortcut('escape', input) && ['draw', 'highlight'].includes(read().toolId) && read().mode === 'idle' && !session.state.get().isGestureActive && read().shortcutsEnabled) {
      if (toolIds.includes('select')) setTool('select')
      navigation.finishFrame(); return true
    }
    // Idle Escape still belongs to the active creation tool (leave it), while select's idle Escape clears selection. Active Escape cancels the gesture.
    const creationEscape = input.type === 'key_down' && matchesCanvasShortcut('escape', input) && creationToolIds.includes(read().toolId)
    const trailEscape = matchesCanvasShortcut('escape', input) && ['eraser', 'laser'].includes(read().toolId)
    if (!creationEscape && !trailEscape && selectionKeys.handle(input)) { navigation.cancel(); navigation.finishFrame(); return true }
    if (drawKeys.handle(input)) { navigation.finishFrame(); return true }
    if (announcements.handle(input)) { navigation.finishFrame(); return true }
    if (toolIds.includes('eraser') && matchesCanvasShortcut('tool-eraser', input)) { setTool('eraser'); navigation.finishFrame(); return true }
    if (toolIds.includes('laser') && matchesCanvasShortcut('tool-laser', input)) { if (read().toolId !== 'laser') setTool('laser'); navigation.finishFrame(); return true }
    // Keyboard ownership, history/busy rejection and click counting have all run before tool shortcuts. Mod+A belongs to selection; bare A to creation.
    const created = creation.handle(input)
    if (created.handled) { navigation.finishFrame(); return created.result ?? true }
    const numbered = toolbarButtons.handle(input)
    if (numbered.handled) { navigation.finishFrame(); return numbered.result ?? true }
    if (input.type === 'frame' && tool !== laserTool) tool.frame?.(input.time)
    const routed = navigation.handle(input)
    const event = routed.replay || input
    const cropped = !routed.handled || routed.replay ? cropTool.dispatch(event) : { handled: false }
    const result = cropped.handled ? cropped.result : routed.replay ? tool.dispatch(routed.replay) : routed.handled ? undefined : tool.dispatch(input)
    navigation.finishFrame()
    // The host uses the synchronous acknowledgement only to prevent browser
    // defaults. History/commit promises retain their normal error contract.
    return input.type.startsWith('key_') ? result ?? (routed.handled || cropped.handled || input.key === 'Escape') : result
  }
  const api = Object.freeze({
    state: Object.freeze({ get: read }),
    tools: Object.freeze([...toolIds]),
    // Only what is passed changes: { preference, system }. state.theme is the result.
    setTheme(patch) { assertActive(); themes.set(patch) },
    getSnappingPreferences() { assertActive(); return snaps.preferences() },
    setSnappingPreferences(patch) { assertActive(); setSnapping(patch) },
    // Every preference by name (preferences.js), and any of them changed (#458).
    getPreferences() { assertActive(); return preferences.get() },
    setPreferences(patch) { assertActive(); preferences.set(patch) },
    // The interface's dialog open now, by name, or null; opened by a key or a menu (dialogs.js, #459).
    getDialog() { assertActive(); return dialogs.get() },
    setDialog(name) { assertActive(); dialogs.set(name) },
    // The right-click menu: where it opens and how, or null (context-menu.js, #440); the interface shuts it.
    getContextMenu() { assertActive(); return contextMenu.get() },
    closeContextMenu(options) { assertActive(); contextMenu.close(options) },
    runAction(id, options) { assertActive(); return actions.run(id, options) },
    // Undo and redo as ⌘Z and ⇧⌘Z do them, and whether there is anything left for them, as the host last said (#439).
    undo() { assertActive(); return stepHistory('undo') },
    redo() { assertActive(); return stepHistory('redo') },
    canUndo() { assertActive(); return session.state.get().history.undo },
    canRedo() { assertActive(); return session.state.get().history.redo },
    getActions() { assertActive(); return actions.describe() },
    canRunAction(id) { assertActive(); return actions.available(id) },
    // The outputs' 透明 switch (#457): whether pictures keep the board's colour behind them, as the
    // output port says (null with no port, or one without the switch), and turning it.
    getOutputBackground() { assertActive(); return typeof output?.background === 'function' ? output.background() : null },
    setOutputBackground(value) {
      assertActive()
      if (typeof output?.setBackground !== 'function') throw editFault('The canvas output port has no background switch.', 'interaction')
      output.setBackground(value)
    },
    // 'ungroup' while ⌘G (runAction('group')) would take a single chosen group apart, else 'group'.
    groupingAction() { assertActive(); return actions.grouping() },
    // A visible locked shape can be an output target without becoming editable.
    getImageCopyTarget(point) {
      assertActive()
      if (!Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return null
      const { camera, focusedGroupId, selectedIds } = read()
      const [hit] = pick.within(screenToCanvas(point, camera))
      if (!hit || targets.lineage(hit).some(record => selectedIds.includes(record.id))) return null
      return targets.target(hit, targets.scopeFor(hit, targets.validScope(focusedGroupId)))
    },
    // Immutable {source,next,selectionCount,styles,toolKeys}; Mixed/unsupported omit value. toolKeys: the styles the tool in hand
    // makes its shape with, none for one that makes no styled shape (#441). Group queries include locked descendants, so Mixed can remain.
    getStyles() { assertActive(); return styles.get() },
    // Single editable AI frame only; drafts are immutable state outside Store. Host owns Enter/blur/Escape, finish saves once.
    getAiFrameSize() { assertActive(); return aiFrameSize.get() },
    getMediaToolbar() { assertActive(); return describeMediaToolbar(context) },
    getGenerationPanel() { assertActive(); return describeGenerationPanel(context) },
    setFilmOptions(options) { assertActive(); return setFilmOptions(context, options) },
    getSlidesShow(id) { assertActive(); return describeSlidesShow(context, id) },
    editAiFrameSize(action) { assertActive(); return aiFrameSize.action(action) },
    // The chosen's styles, or with nothing chosen the next shape's (style-session.js); setNextStyles: the next shape's only (#435).
    setStyles(patch) { assertActive(); return styles.set(patch) },
    setNextStyles(patch) { assertActive(); return styles.setNext(patch) },
    getFilePasteTarget() { assertActive(); return clipboard.fileTarget() },
    getFlatten() { assertActive(); return flatten.get() },
    flatten(action) { assertActive(); return flatten.action(action) },
    setTool(id) { assertActive(); setTool(id) },
    setPenMode(enabled) { assertActive(); cancelTool(); change({ isPenMode: Boolean(enabled) }) },
    setCreationOptions(patch) { assertActive(); creation.setOptions(patch) },
    useRecentTool() { assertActive(); creation.useRecentTool() },
    beginToolDrag(options) { assertActive(); creation.beginToolDrag(options) },
    // The toolbar (#438): a button pressed without a pointer, and the buttons numbered 1–9 and 0
    // (toolbar-buttons.js); `tools` are the tools this product lets it show.
    pressToolbarButton(button) { assertActive(); return toolbarButtons.press(button) },
    numberToolbarButtons(buttons) { assertActive(); toolbarButtons.number(buttons) },
    setWrapMode(enabled) { assertActive(); change({ isWrapMode: Boolean(enabled) }) },
    select(action) { assertActive(); if (session.state.get().isSubmitting) return false; navigation.cancel(); cancelTool(); return selectionNavigation.run(action) },
    // 跳到画布内容 (I01): the first object in reading order chosen and brought into view, and the keys to the board, empty or not.
    skipToContent() { const chosen = api.select('first'); onRequestFocus?.('canvas'); return chosen },
    setInputContext(value) { assertActive(); keyboard.context(value); return textInput.contextChanged() },
    setShortcutsEnabled(enabled) { assertActive(); keyboard.shortcuts(enabled) },
    cropImage(action) { assertActive(); try { return cropTool.action(action) } catch (error) { cropTool.cancel(); report(error); throw error } },
    videoInput(action) { assertActive(); return videoInput.input(action) },
    imageAlt(action) { assertActive(); return imageAlt.action(action) },
    embed(action) { assertActive(); return embeds.action(action) },
    canEmbed() { assertActive(); return embeds.available() },
    link(action) { assertActive(); return links.action(action) },
    getLinks() { assertActive(); return links.get() },
    bookmark(action) { assertActive(); return bookmarks.action(action) },
    canBookmark() { assertActive(); return bookmarks.available() },
    editText(action) { assertActive(); return textEditing.action(action) },
    setEdgeScrolling(enabled) { assertActive(); setEdgeScrolling(enabled) },
    setViewport(value) { assertActive(); minimap.cancel(); navigation.setViewport(value) },
    setMinimap(value) { assertActive(); minimap.setSize(value) },
    navigate(action, point = null, time = Math.max(0, lastTime)) {
      assertActive()
      if (!Number.isFinite(time) || time < 0) throw editFault('Input time must be a finite, non-negative number of milliseconds.', 'interaction')
      lastTime = Math.max(lastTime, time); minimap.cancel(); navigation.navigate(action, point, lastTime); navigation.finishFrame()
    },
    // Whether `navigate(action)` would do something now; reading it follows the state (#442).
    canNavigate(action) { assertActive(); return navigation.can(action) },
    setCamera(value) {
      assertActive()
      if (!value) throw editFault('The camera needs finite coordinates and a positive zoom.', 'interaction')
      const checked = checkedCamera(value)
      keyboard.cancel()
      minimap.cancel()
      navigation.reset()
      cropTool.cancel()
      cancelTool()
      change({ camera: checked })
    },
    dispatch(value) {
      assertActive()
      let input = normalizeInput(value)
      if (input.time < lastTime) throw editFault('Input time must never go back.', 'interaction')
      lastTime = input.time
      if (input.type === 'pointer_leave') { pointer = null; tool.hoverEnd?.(); change({ hoveredId: null, handleCursor: null, ...(read().mode === 'idle' && { bindingTargetId: null }) }); return }
      if (input.type.startsWith('pointer_') && input.point && input.target === 'canvas') pointer = input
      if (input.type.startsWith('pointer_')) longPress.observe(input, read().toolId === 'select')
      if (input.type.startsWith('key_') && pointer) pointer = { ...pointer, altKey: input.altKey, ctrlKey: input.ctrlKey, metaKey: input.metaKey }
      // Pressed with a finger or a pen, until a mouse is pressed again: what it is moved over in between says nothing (I09, I11).
      if (input.type === 'pointer_down' && read().isCoarsePointer !== isTouch(input)) change({ isCoarsePointer: isTouch(input) })
      clipboard.observeKeys(input)
      try {
        const linkEdited = links.beforeKeyboard(input)
        if (linkEdited.handled) return linkEdited.result ?? true
        const bookmarkEdited = bookmarks.beforeKeyboard(input)
        if (bookmarkEdited.handled) return bookmarkEdited.result ?? true
        const embedEdited = embeds.beforeKeyboard(input)
        if (embedEdited.handled) return embedEdited.result ?? true
        const imageEdited = imageAlt.beforeKeyboard(input)
        if (imageEdited.handled) return imageEdited.result ?? true
        if (videoInput.beforeKeyboard(input)) return true
        const noted = noteEditing.beforeKeyboard(input)
        if (noted.handled) return noted.result ?? true
        const edited = textInput.beforeKeyboard(input)
        if (edited.handled) return edited.result ?? true
        const routed = keyboard.route(input)
        const result = routed.input ? dispatchCore(routed.input) : routed.result ?? routed.handled
        if (routed.requestFocus && result === true) onRequestFocus?.(routed.requestFocus)
        return result
      } catch (error) { keyboard.cancel(); minimap.cancel(); navigation.cancel(); cropTool.cancel(); cancelTool(); report(error); throw error }
    },
    dispose() { if (disposed) return; flatten.dispose(); links.dispose(); bookmarks.dispose(); aiFrameSize.dispose(); styles.dispose(); imageAlt.dispose(); embeds.dispose(); clipboard.dispose(); noteEditing.dispose(); textInput.dispose(); textEditing.dispose(); keyboard.cancel(); minimap.cancel(); navigation.cancel(); cropTool.finish(); cancelTool(); laserTool?.cancel(); actions.dispose(); stop(); disposed = true },
  })
  return api
}
