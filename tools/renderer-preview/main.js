import './style.css'
import { canvasHandleMetrics } from '../../src/new-editor/handle-metrics.js'
import { drawInteraction } from '../../src/new-editor/draw-interaction.js'
import { react } from '@tldraw/state'
import { createEditorSession, createCanvasInteraction, canvasToolRegistry } from '../../engine/index.js'
import { mountCanvasRenderer, prepareCanvasFonts, loadGeneratedFrame, measureFrameTitle } from '../../renderer/index.js'
import { createGallery } from './gallery.js'
import { createConnectionGallery } from './arrow-gallery.js'
import { createStrokeGallery, addStrokeLoad } from './stroke-fixtures.js'
import { createNoteGallery } from './note-fixtures.js'
import { createSelectionGallery } from './selection-fixture.js'
import { createPickFixture } from './pick-fixture.js'
import { createFrameTitleFixture } from './frame-title-fixture.js'
import { createCreationFixture } from './creation-fixture.js'
import { createTextEditingFixture, createTextFormatFixture } from './text-editing-fixture.js'
import { createConnectionEditingFixture } from './connection-fixture.js'
import { createNoteEditingFixture } from './note-editing-fixture.js'
import { createSnappingFixture } from './snapping-fixture.js'
import { attachCreationUi } from './creation-ui.js'
import { attachTextUi } from './text-ui.js'
import { attachCanvasInput, controlClickIsRight, isRightPress } from '../../src/new-editor/input.js'
import { attachNavigationUi } from './navigation-ui.js'
import { attachMinimapUi } from './minimap-ui.js'
import { createImageGallery } from './image-fixtures.js'
import { attachImageUi } from './image-ui.js'
import { addVideoLoad } from './video-fixtures.js'
import { attachVideoUi } from './video-ui.js'
import { createDrawGallery } from './draw-fixture.js'
import { createActionsGallery } from './actions-fixture.js'
import { createFrameFixture } from './frame-fixture.js'
import { createEraserFixture } from './eraser-fixture.js'
import { createLaserFixture } from './laser-fixture.js'
import { createFocusFixture } from './focus-fixture.js'
import { createThemeFixture } from './theme-fixture.js'
import { createDetailsFixture } from './details-fixture.js'
import { createOutlinesFixture } from './outlines-fixture.js'
import { attachActionsUi } from './actions-ui.js'
import { memoryTransport } from './transport.js'
import { createCanvasChannel } from '../../src/new-editor/channel.js'
import { createExportFixture } from './export-fixture.js'
import { createAnnotationFixture } from './annotation-fixture.js'
import { attachAnnotationUi } from './annotation-ui.js'
import { installAnnotationProbe } from './annotation-probe.js'
import { attachExportUi } from './export-ui.js'
import { createCopyImageClipboard } from '../../src/new-editor/copy-image-clipboard.js'
import { createBrowserPrint } from '../../src/new-editor/print.js'
import { installExportProbe } from './export-probe.js'
import { readBoard } from './board-state.js'
import { createWindowClipboard } from '../../src/new-editor/clipboard.js'
import { observeEditorTarget } from '../perf/editor-observation.js'
import { createExternalClipboardProbe } from './external-clipboard-probe.js'
import { attachEmbedsUi } from './embeds-ui.js'
import { createEmbedsFixture } from './embeds-fixture.js'
import { createShapeLinksFixture } from './shape-links-fixture.js'
import { attachShapeLinksUi } from './shape-links-ui.js'
import { createBookmarkMetadataClient } from './bookmark-metadata-client.js'
import { createBookmarkMediaClient } from '../../src/new-editor/bookmark-media-client.js'
import { createBookmarkMetadataFixture, createBookmarkMetadataNetwork } from './bookmark-metadata-fixture.js'
import { attachBookmarksUi } from './bookmarks-ui.js'
import { createFlattenUpload } from '../../src/new-editor/flatten-upload.js'
import { attachFlattenUi } from './flatten-ui.js'
import { installFlattenProbe } from './flatten-probe.js'
import { installResourceConflictsProbe } from './resource-conflicts-probe.js'

let ready = false, renderer, controls, metadata, interaction, session, transport, clipboardAdapter, canvasOutput, bookmarkNetwork, cameraTimer, failure = null, decodedImages = 0, snapshotReads = 0, dismissedRuntimeError = null
const visibleRuntimeError = () => { const error = session?.state.get().lastError; return error !== dismissedRuntimeError ? error : null }
const disposers = []
const cleanup = () => { clearTimeout(cameraTimer); for (const dispose of disposers.splice(0).reverse()) { try { dispose() } catch { /* Continue releasing remaining preview resources. */ } } }
const host = document.querySelector('#canvas'), status = document.querySelector('#status')
const getState = () => {
  const state = interaction?.state.get()
  return Object.freeze({ ready, error: failure, count: metadata?.count || 0, counts: metadata ? Object.freeze({ ...metadata.counts }) : null, camera: state ? { ...state.camera } : null,
    focusedGroupId: state?.focusedGroupId, isWrapMode: state?.isWrapMode, selectedIds: state ? [...state.selectedIds] : [], hoveredId: state?.hoveredId || null, mode: state?.mode || 'idle', toolId: state?.toolId, temporaryTool: state?.temporaryTool, contentOffscreen: state?.contentOffscreen, needsFrame: state?.needsFrame, edgeScrolling: state?.edgeScrolling, shortcutsEnabled: state?.shortcutsEnabled, inputContext: state ? { ...state.inputContext } : null,
    creation: state?.creation && structuredClone(state.creation),
    snappingPreferences: state?.snappingPreferences && { ...state.snappingPreferences },
    textEditing: state?.textEditing && structuredClone(state.textEditing), contextMenu: state?.contextMenu && structuredClone(state.contextMenu),
    imageAltEditing: state?.imageAltEditing && structuredClone(state.imageAltEditing),
    embedEditing: state?.embedEditing && structuredClone(state.embedEditing),
    bookmarkEditing: state?.bookmarkEditing && structuredClone(state.bookmarkEditing), bookmarkJobs: state?.bookmarkJobs && structuredClone(state.bookmarkJobs),
    ...(metadata?.bookmarkMetadataFixture && !metadata.bookmarkMediaFixture && { bookmarkRequests: bookmarkNetwork?.inspect() }),
    interactingEmbedId: state?.interactingEmbedId || null,
    theme: state?.theme, themePreference: state?.themePreference,
    ...(metadata?.themeFixture && { themeCells: metadata.cells }),
    linkEditing: state?.linkEditing && structuredClone(state.linkEditing),
    interactingVideoId: state?.interactingVideoId || null, videoPlayback: state?.videoPlayback && structuredClone(state.videoPlayback),
    croppingId: state?.croppingId || null, cropZoom: state?.cropZoom || 0, isPenMode: state?.isPenMode || false,
    selectedShapes: [], ...readBoard(metadata, session, interaction, failure),
    revision: session?.state.get().revision, commitCalls: transport?.getCommitCount?.() ?? null, submitting: session?.state.get().isSubmitting || false, pasteAtCursor: state?.pasteAtCursor, clipboardBusy: state?.clipboardBusy || false, privateClipboard: clipboardAdapter?.inspect(), lastError: state?.lastError || visibleRuntimeError() || null, lastNotice: state?.lastNotice || null,
    minimap: state?.minimap ? structuredClone(state.minimap) : null,
    overlays: state ? structuredClone(state.overlays) : [], snapshotReads, renderedShapes: host.querySelectorAll('[data-shape-id]').length, imageCount: host.querySelectorAll('img').length, decodedImages })
}
Object.defineProperty(window, '__HICANVAS_RENDERER_PREVIEW__', { value: Object.freeze({ getState, inspectTarget: id => observeEditorTarget(session, interaction, transport, id, snapshotReads), getCamera: () => controls?.getCamera() || null, resetCamera: (camera, { clearSelection = false } = {}) => {
  if (!controls) throw new Error('预览尚未挂载。')
  controls.resetCamera(camera)
  if (clearSelection) interaction.select('clear')
}, setStyles: patch => interaction.setStyles(patch) }), writable: false, configurable: false })

try {
  await prepareCanvasFonts(document, { onWarning: async diagnostic => {
    const response = await fetch('/__renderer_font_warning', { method: 'POST', headers: { 'content-type': 'application/json', 'x-hicanvas-client': '1' }, body: JSON.stringify(diagnostic) })
    if (!response.ok) throw new Error('本机校准日志写入失败。')
  } })
  const params = new URLSearchParams(location.search), gallery = params.get('gallery')
  if (['videos', 'image-import', 'bookmark-media'].includes(gallery)) { const response = await fetch(`/__renderer_fixture?gallery=${gallery}`); if (!response.ok) throw new Error('媒体夹具不可用。'); metadata = await response.json() }
  else if (gallery === 'flatten') { const response = await fetch(`/__renderer_fixture?gallery=flatten&case=${encodeURIComponent(params.get('case') || 'static')}`); if (!response.ok) throw new Error('扁平化夹具不可用。'); metadata = await response.json() }
  else if (gallery === 'clipboard') metadata = await (await fetch(`/__clipboard_fixture?board=${params.get('board') === 'target' ? 'target' : 'source'}`)).json()
  else if (gallery === 'embed-editing') metadata = params.get('embedCase') === 'bookmarks' ? createBookmarkMetadataFixture() : createEmbedsFixture(params.get('embedCase'))
  else if (gallery === 'shape-links') metadata = createShapeLinksFixture()
  else if (gallery === 'annotation') metadata = createAnnotationFixture(params.get('case') || 'drawing', Number(params.get('zoom') || 1))
  else if (gallery === 'export') metadata = createExportFixture(undefined, params.get('case') || 'static')
  else if (gallery === 'slides') { const response = await fetch(`/__renderer_fixture?gallery=slides&case=${encodeURIComponent(params.get('case') || 'base')}`); if (!response.ok) throw new Error('Slides 夹具不可用。'); metadata = await response.json() }
  else if (gallery === 'draw-input') metadata = createDrawGallery()
  else if (gallery === 'selection-actions') metadata = createActionsGallery()
  else if (gallery === 'frame-interaction') metadata = createFrameFixture(params.get('frameCase') || 'drag')
  else if (gallery === 'eraser') metadata = createEraserFixture(params.get('eraseCase') || 'multi')
  else if (gallery === 'laser') metadata = createLaserFixture(params.get('laserCase') || 'empty')
  else if (gallery === 'focus-keys') metadata = createFocusFixture(params.get('focusCase') === 'video')
  else if (gallery === 'creation') metadata = createCreationFixture()
  else if (gallery === 'connection-editing') metadata = createConnectionEditingFixture()
  else if (gallery === 'note-editing') metadata = createNoteEditingFixture()
  else if (gallery === 'snapping') metadata = createSnappingFixture(params.get('snapCase'))
  else if (gallery === 'theme') metadata = createThemeFixture()
  else if (gallery === 'details') metadata = createDetailsFixture(params.get('detailsCase') || 'frames')
  else if (gallery === 'outlines') metadata = createOutlinesFixture(params.get('outlinesCase') || 'board')
  else if (gallery === 'text-format') metadata = createTextFormatFixture(params.get('commands'))
  else if (['text-editing', 'text-formatted'].includes(gallery)) metadata = createTextEditingFixture(gallery === 'text-formatted')
  else if (gallery === 'selection-semantics') metadata = createSelectionGallery()
  else if (gallery === 'pick') metadata = createPickFixture()
  else if (['frame-performance', 'frame-performance-plain'].includes(gallery)) metadata = createFrameTitleFixture(await (await fetch('/__renderer_fixture?count=5000')).json(), gallery === 'frame-performance')
  else if (['arrows', 'routes', 'lines', 'bindings', 'bound-elbows'].includes(gallery)) metadata = createConnectionGallery(gallery)
  else if (gallery === 'images') metadata = createImageGallery()
  else if (gallery?.startsWith('note-') || gallery === 'frame-titles') metadata = createNoteGallery(gallery)
  else if (gallery) metadata = gallery.startsWith('stroke-') ? createStrokeGallery(gallery) : createGallery(gallery)
  else {
    const response = await fetch(`/__renderer_fixture?count=${encodeURIComponent(params.get('count') || '500')}&dash=${encodeURIComponent(params.get('dash') || 'solid')}`)
    if (!response.ok) throw new Error('合成规模仅支持 500、2000、5000。')
    metadata = await response.json()
    if (params.get('strokes') === '500') metadata = addStrokeLoad(metadata)
  }
  if (params.get('videos') === '3') metadata = addVideoLoad(metadata)
  if (gallery === 'videos') metadata.videoGallery = true
  // A board the preview service provisioned is read and written as the product does (#405).
  const board = `?conversation=${encodeURIComponent(metadata.conversationId)}`
  transport = metadata.persistent ? createCanvasChannel({ url: path => path + board }) : memoryTransport(metadata.snapshot)
  if (metadata.textEditingFixture && params.get('slowTextSave') === '1') {
    const commit = transport.commit
    transport.commit = async request => { await new Promise(resolve => setTimeout(resolve, 400)); return commit(request) }
  }
  const actorKey = `preview-actor:${metadata.conversationId || gallery || metadata.count}`
  const actor = sessionStorage.getItem(actorKey) || `preview:${crypto.randomUUID()}`
  sessionStorage.setItem(actorKey, actor)
  metadata.actor = actor
  if (metadata.flattenFixture) {
    const commit = transport.commit; let count = 0
    transport.commit = request => { count++; return commit(request) }; transport.getCommitCount = () => count
  }
  const camera = (await transport.readView?.())?.camera || metadata.viewState.camera
  let hostError = null, wasSubmitting = false, wasClipboardBusy = false, lastEmbedId = null
  const showError = error => { hostError = error; status.textContent = `操作失败：${error.message}` }
  // Fixtures keep the clipboard in memory: the system's is never touched.
  const sandbox = metadata.clipboardFixture === true || metadata.slidesFixture === true
    || params.get('resourceConflicts') === '1' && metadata.imageImportFixture === true
  clipboardAdapter = createWindowClipboard({ host, transport, sandbox, onError: showError })
  disposers.push(installResourceConflictsProbe({ params, metadata, transport, clipboardAdapter }))
  session = await createEditorSession({ transport, actor })
  disposers.push(() => session.dispose())
  if (metadata.persistent) { const records = session.store.allRecords(); metadata.count = records.filter(r => r.typeName === 'shape' && (!metadata.flattenFixture || r.opacity !== 0)).length; metadata.counts = records.filter(r => r.typeName === 'shape').reduce((counts, r) => ({ ...counts, [r.type]: (counts[r.type] || 0) + 1 }), {}); metadata.assetCount = records.filter(r => r.typeName === 'asset').length }
  // Observation counter proves pointer hit queries do not serialize the board.
  const originalSnapshot = session.store.getStoreSnapshot.bind(session.store)
  session.store.getStoreSnapshot = (...args) => { snapshotReads++; return originalSnapshot(...args) }
  const trailTools = metadata.shapeLinksFixture ? Object.keys(canvasToolRegistry) : metadata.eraserFixture ? ['select', 'hand', 'draw', 'highlight', 'eraser'] : metadata.laserFixture ? ['select', 'hand', 'draw', 'eraser', 'laser', 'text'] : null
  bookmarkNetwork = createBookmarkMetadataNetwork({ empty: !metadata.bookmarkMetadataFixture })
  disposers.push(() => bookmarkNetwork.dispose())
  const bookmarkClient = metadata.bookmarkMediaFixture
    ? createBookmarkMediaClient({ boardId: metadata.conversationId, actor, document, onNotice: message => showError(new Error(message)) })
    : createBookmarkMetadataClient({ fetch: bookmarkNetwork.fetch })
  if (metadata.bookmarkMetadataFixture && !metadata.bookmarkMediaFixture) Object.defineProperty(window, '__HICANVAS_BOOKMARK_NETWORK__', { value: Object.freeze({ release: () => bookmarkNetwork.release() }) })
  const flattenPort = metadata.flattenFixture ? createFlattenUpload({ metadata, document, host, format: params.get('flattenFormat') || 'png' }) : undefined
  const openLink = url => { window.open(url, '_blank', 'noopener,noreferrer') }
  // A check never depends on how the computer is set: light unless asked otherwise.
  const darkSystem = window.matchMedia('(prefers-color-scheme: dark)'), systemTheme = () => darkSystem.matches ? 'dark' : 'light'
  const fixtureTools = metadata.focusFixture || metadata.annotationFixture || gallery === 'creation' || metadata.textEditingFixture
    || metadata.connectionEditingFixture || metadata.noteEditingFixture || metadata.outlinesFixture
  const toolIds = trailTools ? (params.get('limited') === '1' ? ['select'] : trailTools)
    : fixtureTools ? Object.keys(canvasToolRegistry) : ['select', 'hand', 'draw', 'highlight']
  const outputPort = {
    run: options => canvasOutput?.run(options) ?? { status: 'unavailable', reason: 'output-unavailable' },
    availability: options => canvasOutput ? canvasOutput.availability(options) : 'output-unavailable',
  }
  interaction = createCanvasInteraction({
    session, theme: { preference: params.get('theme') || 'light', system: systemTheme() }, flatten: flattenPort, output: outputPort,
    clipboard: clipboardAdapter.port, bookmarkMetadata: bookmarkClient, boardId: metadata.conversationId || '',
    snapping: { enabled: params.get('snapping') === '1', grid: params.get('grid') === '1' }, displayName: params.get('displayName'),
    onRequestFocus: target => { if (target === 'canvas') host.focus({ preventScroll: true }) }, openLink, toolIds, camera,
    pageId: metadata.viewState.currentPageId, viewport: { w: host.clientWidth, h: host.clientHeight }, inputDevice: params.get('device') || null,
    invertZoom: params.get('invertZoom') === '1', reduceMotion: params.get('reduceMotion') === '1',
    edgeScrolling: params.get('edgeScrolling') !== '0', shortcutsEnabled: params.get('shortcuts') !== '0',
    controlPointSnapping: params.get('controlSnapping') === '1', measureFrameTitle, handleMetrics: canvasHandleMetrics,
  })
  if (metadata.clipboardFixture) Object.defineProperty(window, '__HICANVAS_EXTERNAL_CLIPBOARD_PROBE__', { value: createExternalClipboardProbe({ session, interaction, document, onError: showError }) })
  disposers.push(() => interaction.dispose())
  const followSystem = () => interaction.setTheme({ system: systemTheme() })
  darkSystem.addEventListener('change', followSystem); disposers.push(() => darkSystem.removeEventListener('change', followSystem))
  renderer = mountCanvasRenderer(host, { store: session.store, camera, pageId: metadata.viewState.currentPageId, loadGeneratedFrame, theme: interaction.state.get().theme, reduceMotion: params.get('reduceMotion') === '1', onVideoInput: value => interaction.videoInput(value), onEmbedInput: value => interaction.embed(value), textEditing: {
    onChange: (content, selection) => interaction.editText({ type: 'update', content, selection }),
    onSelection: selection => interaction.editText({ type: 'selection', selection }),
    onInputContext: value => interaction.setInputContext(value),
    onOpenLink: openLink,
    onError: error => { failure = error.message; status.textContent = `文字视图失败：${error.message}` },
    isBoardPress: event => isRightPress(event, controlClickIsRight(window)),
  } })
  disposers.push(() => renderer.unmount())
  const instructions = `${metadata.count} 个合成元素 · D/B/X 画笔 · ⇧D 荧光笔 · Shift 接直线 · Shift 点击增减／框选追加 · Ctrl 反转框选 · Alt 涂抹 · Shift 拖动锁轴 · Enter/Esc 组导航 · Tab 顺序选择 · 拖动移动 · 角点／边线缩放 · 角外旋转 · Shift 等比／15° · Alt 中心缩放 · H 手形／空格平移 · Z 缩放 · ⇧0/1/2 · ⌘/Ctrl Z 撤销 · Esc 取消${metadata.persistent ? ' · 松手保存' : ' · 临时预览，刷新还原'}`
  const navigation = attachNavigationUi(host, interaction, showError, (...args) => controls.navigate(...args))
  disposers.push(() => navigation.dispose())
  if (metadata.flattenFixture) {
    const flattenUi = attachFlattenUi(navigation.element, interaction, showError)
    disposers.push(() => flattenUi.dispose())
    disposers.push(installFlattenProbe({ host, session, interaction, transport }))
  }
  if (metadata.exportFixture) {
    // Printing goes to the shell's bridge where the page has one, as the product's output (#622).
    const printer = createBrowserPrint({ document: host.ownerDocument, shellPrint: host.ownerDocument.defaultView?.hiCanvasDesktop?.print })
    const output = canvasOutput = attachExportUi(navigation.element, host, session, interaction, showError, { clipboard: createCopyImageClipboard(), printer })
    output.update()
    disposers.push(() => output.dispose())
    disposers.push(installExportProbe({ host, session, interaction, transport, output }))
  }
  if (metadata.annotationFixture) {
    const output = attachAnnotationUi(navigation.element, host, session, interaction, metadata.annotationTarget, showError)
    disposers.push(() => output.dispose())
    disposers.push(installAnnotationProbe({ host, session, interaction, transport, output }))
  }
  controls = attachCanvasInput(host, interaction, { onError: showError })
  disposers.push(() => controls.dispose())
  const minimap = attachMinimapUi(navigation.element, host, interaction, { store: session.store, pageId: metadata.viewState.currentPageId, dispatch: input => controls.dispatch(input), onError: showError })
  disposers.push(() => minimap.dispose())
  const videos = gallery === 'videos' ? attachVideoUi(host, interaction, session, metadata, showError) : null
  if (videos) disposers.push(() => videos.dispose())
  const images = ['images', 'image-import'].includes(gallery) ? attachImageUi(host, interaction, session, renderer, showError, params.get('reduceMotion') === '1', metadata) : null
  if (images) disposers.push(() => images.dispose())
  disposers.push(clipboardAdapter.attach(interaction, { onFiles: (images ?? videos)?.paste }))
  const creationUi = gallery === 'creation' || metadata.textEditingFixture || metadata.connectionEditingFixture || metadata.noteEditingFixture || metadata.annotationFixture || metadata.outlinesFixture ? attachCreationUi(host, interaction, () => controls, showError, { annotation: Boolean(metadata.annotationFixture) }) : null
  if (creationUi) disposers.push(() => creationUi.dispose())
  const actionsUi = gallery === 'selection-actions' || metadata.clipboardFixture ? attachActionsUi(navigation.element, host, interaction, showError, metadata.clipboardFixture) : null
  if (actionsUi) disposers.push(() => actionsUi.dispose())
  const embedsUi = attachEmbedsUi(navigation.element, host, interaction, showError, metadata.embedsFixture === true)
  const linksUi = attachShapeLinksUi(navigation.element, host, interaction, showError)
  disposers.push(() => linksUi.dispose())
  disposers.push(() => embedsUi.dispose())
  const bookmarksUi = attachBookmarksUi(navigation.element, host, interaction, showError, metadata.bookmarkMetadataFixture === true)
  disposers.push(() => bookmarksUi.dispose())
  const textUi = metadata.textEditingFixture ? attachTextUi(creationUi.element, interaction, session.store, showError) : null
  if (textUi) disposers.push(() => textUi.dispose())
  const stop = react('preview interaction view', () => {
    const state = interaction.state.get()
    const endedEmbed = lastEmbedId && lastEmbedId !== state.interactingEmbedId ? lastEmbedId : null
    lastEmbedId = state.interactingEmbedId
    // Reclaim only the former frame's focus. An outside form already focused
    // by its native pointer/default action keeps its own input context.
    if (endedEmbed && document.activeElement?.dataset.embedContent === endedEmbed) host.focus({ preventScroll: true })
    drawInteraction(renderer, interaction)
    linksUi.update(state, session.state.get().isSubmitting)
    navigation.update(state); videos?.update(state); images?.update(state); creationUi?.update(state, session.state.get().isSubmitting); textUi?.update(state, session.state.get().isSubmitting); actionsUi?.update(); canvasOutput?.update(); controls?.wake()
    minimap.update(state)
    embedsUi.update(state, session.state.get().isSubmitting)
    bookmarksUi.update(state)
    // File I/O feedback must survive the background refresh for the same save.
    const submitting = session.state.get().isSubmitting
    // A new clipboard action dismisses the previous save's message even when
    // it needs no transaction (copy / all skipped). A new runtime error has a
    // different identity and remains visible; runtime state itself is intact.
    if (state.clipboardBusy && !wasClipboardBusy) dismissedRuntimeError = session.state.get().lastError
    if (submitting && !wasSubmitting || state.clipboardBusy && !wasClipboardBusy) hostError = null
    wasSubmitting = submitting; wasClipboardBusy = state.clipboardBusy
    const error = state.lastError || visibleRuntimeError() || hostError
    const message = error ? `操作失败：${error.message}` : state.lastNotice?.message || (ready ? instructions : status.textContent)
    if (status.textContent !== message) status.textContent = message
    clearTimeout(cameraTimer)
    if (metadata.persistent) cameraTimer = setTimeout(() => {
      void transport.saveView({ version: 1, ...metadata.viewState, camera: state.camera }).catch(showError)
    }, 200)
  })
  disposers.push(stop)
  window.addEventListener('pagehide', cleanup, { once: true })
  // Only this synthetic performance workload requests playback explicitly.
  // Saved autoplay flags never start real or synthetic boards on their own.
  if (params.get('videos') === '3') {
    const video = session.store.allRecords().find(r => r.typeName === 'shape' && r.type === 'video' && r.props.assetId === 'asset:video-perf')
    interaction.videoInput({ type: 'playback', event: 'play', id: video.id, assetId: video.props.assetId, time: 0, playing: true })
  }
  await document.fonts.ready
  await Promise.all([...host.querySelectorAll('img')].map(async image => { await image.decode(); decodedImages++ }))
  await Promise.all([...host.querySelectorAll('video')].map(video => video.readyState >= 1 || video.error ? null : new Promise((resolve, reject) => { const timer = setTimeout(() => reject(new Error('合成视频未就绪。')), 10000); const done = () => { clearTimeout(timer); video.removeEventListener('loadedmetadata', done); video.removeEventListener('error', done); resolve() }; video.addEventListener('loadedmetadata', done); video.addEventListener('error', done) })))
  if (params.get('videos') === '3') {
    const end = performance.now() + 10000
    while (true) {
      const videos = [...host.querySelectorAll('video')]
      if (videos.length === 3 && videos.every(video => video.readyState >= 2) && videos.filter(video => !video.paused && video.currentTime > .05).length === 1 && videos.filter(video => video.paused).length === 2) break
      if (performance.now() >= end) throw new Error('性能夹具必须三条已解帧、恰好一条在播，拒绝无效样本。')
      await new Promise(resolve => setTimeout(resolve, 20))
    }
  }
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  if (getState().renderedShapes !== metadata.count) throw new Error('渲染元素数量与合成快照不一致。')
  ready = true
  status.textContent = instructions
} catch (error) { cleanup(); failure = error.message; status.textContent = `预览失败：${failure}` }
