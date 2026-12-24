// Each suite's steps are read when they run, not with the table: a check runs one suite of forty (#906).
const later = (read, name) => async (...given) => (await read())[name](...given)
const focusSmoke = later(() => import('./focus-smoke.mjs'), 'focusSmoke')
const prepareSlidesProbe = later(() => import('./slides-smoke.mjs'), 'prepareSlidesProbe')
const slidesSmoke = later(() => import('./slides-smoke.mjs'), 'slidesSmoke')
const frameSmoke = later(() => import('./frame-smoke.mjs'), 'frameSmoke')
const prepareVideoProbe = later(() => import('./video-smoke.mjs'), 'prepareVideoProbe')
const videoSmoke = later(() => import('./video-smoke.mjs'), 'videoSmoke')
const videoFramesSmoke = later(() => import('./video-frames-smoke.mjs'), 'videoFramesSmoke')
const mediaCleanupSmoke = later(() => import('./media-cleanup-smoke.mjs'), 'mediaCleanupSmoke')
const bandsSmoke = later(() => import('./bands-smoke.mjs'), 'bandsSmoke')
const copiesSmoke = later(() => import('./copies-smoke.mjs'), 'copiesSmoke')
const imageImportSmoke = later(() => import('./image-smoke.mjs'), 'imageImportSmoke')
const prepareImageProbe = later(() => import('./image-smoke.mjs'), 'prepareImageProbe')
const picturesSmoke = later(() => import('./pictures-smoke.mjs'), 'picturesSmoke')
const svgImportSmoke = later(() => import('./svg-smoke.mjs'), 'svgImportSmoke')
const svgSecuritySmoke = later(() => import('./svg-smoke.mjs'), 'svgSecuritySmoke')
const snappingSmoke = later(() => import('./snapping-smoke.mjs'), 'snappingSmoke')
const noteSmoke = later(() => import('./note-smoke.mjs'), 'noteSmoke')
const connectionSmoke = later(() => import('./connection-smoke.mjs'), 'connectionSmoke')
const targetsSmoke = later(() => import('./targets-smoke.mjs'), 'targetsSmoke')
const placesSmoke = later(() => import('./places-smoke.mjs'), 'placesSmoke')
const elbowSmoke = later(() => import('./elbow-smoke.mjs'), 'elbowSmoke')
const textEditingSmoke = later(() => import('./text-editing-smoke.mjs'), 'textEditingSmoke')
const richTextSmoke = later(() => import('./rich-text-smoke.mjs'), 'richTextSmoke')
const prepareTextFormatProbe = later(() => import('./text-format-smoke.mjs'), 'prepareTextFormatProbe')
const textFormatSmoke = later(() => import('./text-format-smoke.mjs'), 'textFormatSmoke')
const reclickSmoke = later(() => import('./reclick-smoke.mjs'), 'reclickSmoke')
const typingPressSmoke = later(() => import('./typing-press-smoke.mjs'), 'typingPressSmoke')
const commandSmoke = later(() => import('./command-smoke.mjs'), 'commandSmoke')
const themeSmoke = later(() => import('./theme-smoke.mjs'), 'themeSmoke')
const detailsSmoke = later(() => import('./details-smoke.mjs'), 'detailsSmoke')
const hintsSmoke = later(() => import('./hints-smoke.mjs'), 'hintsSmoke')
const cropSmoke = later(() => import('./crop-smoke.mjs'), 'cropSmoke')
const outlinesSmoke = later(() => import('./outlines-smoke.mjs'), 'outlinesSmoke')
const actionsSmoke = later(() => import('./actions-smoke.mjs'), 'actionsSmoke')
const duplicateSmoke = later(() => import('./duplicate-smoke.mjs'), 'duplicateSmoke')
const laserSmoke = later(() => import('./laser-smoke.mjs'), 'laserSmoke')
const eraserSmoke = later(() => import('./eraser-smoke.mjs'), 'eraserSmoke')
const drawSmoke = later(() => import('./draw-smoke.mjs'), 'drawSmoke')
const creationSmoke = later(() => import('./creation-smoke.mjs'), 'creationSmoke')
const selectionSemanticsSmoke = later(() => import('./selection-semantics-smoke.mjs'), 'selectionSemanticsSmoke')
const selectionContextSmoke = later(() => import('./selection-context-smoke.mjs'), 'selectionContextSmoke')
const pickSmoke = later(() => import('./pick-smoke.mjs'), 'pickSmoke')
const keyboardSmoke = later(() => import('./keyboard-smoke.mjs'), 'keyboardSmoke')
const minimapSmoke = later(() => import('./minimap-smoke.mjs'), 'minimapSmoke')
const handleSmoke = later(() => import('./handle-smoke.mjs'), 'handleSmoke')
const cameraSmoke = later(() => import('./camera-smoke.mjs'), 'cameraSmoke')
const bookmarkMediaSmoke = later(() => import('./bookmark-media-smoke.mjs'), 'bookmarkMediaSmoke')
const prepareBookmarkMediaProbe = later(() => import('./bookmark-media-smoke.mjs'), 'prepareBookmarkMediaProbe')

const sample = (key, run, args = () => []) => ({
  [key]: context => run(context.window, context.manifest.output, ...args(context)),
})
const suite = (flag, key, query, samples, options = {}) => ({ flag, key, query, samples, report: ['runtime'], ...options })
const source = { report: ['runtime', 'sourceHash'] }
// A suite of stages (native-part.mjs), which the machines that share it take in turn (#316, #883). Each stage opens a
// board of its own, so none is opened before them and the suite has no address.
const staged = (flag, key, samples, options) =>
  suite(flag, key, null, samples.map(([name, run]) => sample(name, run, ({ stage }) => [stage])), { shares: true, ...options })

// The order is the priority: a manifest with two flags takes the earlier row's.
const suites = [
  suite('resourceConflictsOnly', 'resource-conflicts', null, [{
    resourceConflicts: async ({ window, manifest, prepared, stage }) =>
      (await import('./resource-conflicts-smoke.mjs')).resourceConflictsSmoke(window, manifest.output, prepared, manifest.url, stage),
  }], {
    shares: true,
    open: async context => {
      const { prepareResourceConflictsProbe } = await import('./resource-conflicts-smoke.mjs')
      const prepared = await prepareResourceConflictsProbe({ createWindow: context.createWindow, errors: context.errors })
      return { window: prepared.window, prepared }
    },
    reportBefore: ['pid', 'fingerprint'], guardKey: 'native', guardCalls: context => context.prepared.blocked,
  }),
  suite('copyImageOnly', 'copy-image', 'gallery=export&case=static&edgeScrolling=0&reduceMotion=1', [{
    copyImage: async context => (await import('./copy-image-smoke.mjs')).copyImageSmoke(context.window, context.manifest.output, context.prepared, context.manifest.url),
  }], {
    // In WebKit only (#622), as is the print check that shares its guards.
    open: async context => {
      const prepared = await (await import('./copy-image-webkit.mjs')).prepareCopyImageWebKit(context)
      return { window: prepared.window, prepared }
    },
    reportBefore: ['pid', 'fingerprint'], guardKey: 'native',
    guardCalls: context => context.prepared.blocked,
  }),
  suite('printOnly', 'print', 'gallery=export&case=static&edgeScrolling=0&reduceMotion=1', [{
    print: async context => (await import('./print-smoke.mjs')).printSmoke(context),
  }], {
    open: async context => {
      const { preparePrintProbe } = await import('./print-smoke.mjs')
      const prepared = await preparePrintProbe(context)
      return { window: prepared.window, prepared }
    },
    reportBefore: ['pid', 'fingerprint'], guardKey: 'native',
    guardCalls: context => context.prepared.blocked,
  }),
  suite('recordConflictsOnly', 'record-conflicts', 'gallery=image-import&edgeScrolling=0&reduceMotion=1', [{
    recordConflicts: async context => (await import('./record-conflicts-smoke.mjs')).recordConflictsSmoke(context.window, context.manifest.output, context.prepared, context.manifest.url),
  }], {
    open: async context => {
      const { prepareRecordConflictsProbe } = await import('./record-conflicts-smoke.mjs')
      const prepared = await prepareRecordConflictsProbe({ createWindow: context.createWindow, errors: context.errors })
      return { window: prepared.window, prepared }
    },
    reportBefore: ['pid', 'fingerprint'], guardKey: 'native',
    guardCalls: context => context.prepared.blocked,
  }),
  // In WebKit only (#622, #719): its window is opened and guarded by its preparation (flatten-smoke.mjs).
  suite('flattenOnly', 'flatten', null, [{
    flatten: async context => (await import('./flatten-smoke.mjs')).flattenSmoke(context.window, context.manifest.output, context.prepared, context.stage),
  }], {
    open: async context => (await import('./flatten-smoke.mjs')).prepareFlattenProbe(context),
    ...source, shares: true, guardCalls: context => context.prepared.blocked,
  }),
  suite('shapeLinksOnly', 'shape-links', null, [{
    shapeLinks: async ({ window, manifest, prepared, stage }) =>
      (await import('./shape-links-smoke.mjs')).shapeLinksSmoke(window, manifest.output, prepared, manifest.url, stage),
  }], {
    shares: true,
    // In WebKit only (#622): its window is opened and guarded by its preparation (shape-links-smoke.mjs).
    open: async context => {
      const { prepareShapeLinksProbe } = await import('./shape-links-smoke.mjs')
      const prepared = await prepareShapeLinksProbe({ createWindow: context.createWindow, errors: context.errors })
      return { window: prepared.window, prepared }
    },
    reportBefore: ['pid', 'fingerprint'], guardKey: 'native',
    guardCalls: context => context.prepared.blocked,
  }),
  // In WebKit only (#622, #717): its window is opened and guarded by its preparation (embeds-smoke.mjs);
  // its Gist walk opens a side window of its own that counts every request (an audit).
  suite('embedsOnly', 'embeds', null, [{
    embeds: async ({ window, manifest, prepared, stage, createWindow }) => {
      const { embedsSmoke } = await import('./embeds-smoke.mjs'), { gistSecuritySmoke } = await import('./gist-security-smoke.mjs')
      return embedsSmoke(window, manifest.output, prepared, { origin: manifest.url, stage, createWindow, runGist: gistSecuritySmoke })
    },
  }], {
    shares: true,
    open: async context => {
      const prepared = await (await import('./embeds-smoke.mjs')).prepareEmbedsCheck(context)
      return { window: prepared.window, prepared }
    },
    reportBefore: ['pid', 'fingerprint'], guardKey: 'native',
    guardCalls: context => context.prepared.blocked,
  }),
  // In WebKit only (#622): its window is opened and guarded by its preparation (bookmark-media-smoke.mjs).
  suite('bookmarkMediaOnly', 'bookmark-media', 'gallery=bookmark-media&edgeScrolling=0', [sample('bookmarkMedia', bookmarkMediaSmoke, context => [context.prepared])], {
    ...source, reportBefore: ['pid'],
    open: async context => {
      const prepared = await prepareBookmarkMediaProbe(context)
      return { window: prepared.window, prepared }
    },
    guardCalls: context => context.prepared.calls,
  }),
  staged('focusOnly', 'focus-keys', [['focus', focusSmoke]], source),
  suite('slidesOnly', 'slides', 'gallery=slides&edgeScrolling=0', [{
    ...sample('slides', slidesSmoke), guards: context => context.prepared.negative,
  }], {
    // In WebKit only (#622): its guard goes in through the window's context (slides-smoke.mjs).
    ...source, prepare: context => prepareSlidesProbe(context.window),
    guardCalls: context => context.prepared.calls,
  }),
  staged('framesOnly', 'frames', [['frames', frameSmoke]]),
  // Its SVG security sample opens a window of its own that counts every request (an audit), as the
  // legacy branch did; the image window stays the one a failure pictures.
  suite('imagesOnly', 'image-import', 'gallery=image-import&edgeScrolling=0', [
    sample('images', imageImportSmoke, context => [context.manifest.imageFiles]),
    {
      ...sample('svg', svgImportSmoke, context => [context.manifest.imageFiles]),
      svgSecurity: ({ createWindow, manifest }) => svgSecuritySmoke(createWindow, new URL(manifest.url).origin, manifest.svgSecurity, manifest.output),
    },
    sample('mediaCleanup', mediaCleanupSmoke, context => [context.manifest.imageFiles]),
    // Last: it adds to the board.
    sample('pictures', picturesSmoke),
  ], { inTurns: true, prepare: context => prepareImageProbe(context.window) }),
  // The first frames alone, in WebKit (#661): video-check.mjs --frames.
  suite('videoFramesOnly', 'video-frames', 'gallery=videos&edgeScrolling=0', [
    sample('videoFrames', videoFramesSmoke, context => [context.manifest.videoFiles]),
  ], {
    prepare: context => prepareVideoProbe(context.window),
  }),
  suite('videosOnly', 'videos', 'gallery=videos&edgeScrolling=0', [
    sample('videos', videoSmoke, context => [context.manifest.videoFiles]),
    // Last: it adds to the board. Pictures, among the videos for its machine alone: a Mac (#809).
    sample('copies', copiesSmoke),
  ], { prepare: context => prepareVideoProbe(context.window) }),
  // What needs no Mac of the videos': Linux runs it (video-check.mjs --board, #918).
  suite('videoBoardOnly', 'video-board', 'gallery=videos&edgeScrolling=0', [
    sample('mediaCleanup', mediaCleanupSmoke, context => [context.manifest.videoFiles, 'video']),
    // Last: it adds to the board.
    sample('bands', bandsSmoke),
  ], { prepare: context => prepareVideoProbe(context.window) }),
  staged('snappingOnly', 'snapping', [['snapping', snappingSmoke]]),
  staged('notesOnly', 'note-editing', [['notes', noteSmoke]]),
  staged('connectionsOnly', 'connection-editing', [
    ['connections', connectionSmoke], ['targets', targetsSmoke], ['places', placesSmoke], ['elbow', elbowSmoke],
  ]),
  staged('textEditingOnly', 'text-editing', [['textEditing', textEditingSmoke], ['richText', richTextSmoke]]),
  suite('textFormatOnly', 'text-format', null, [sample('textFormat', textFormatSmoke, context => [context.prepared, context.stage])], {
    shares: true, prepare: context => prepareTextFormatProbe(context.window),
  }),
  staged('typingOnly', 'typing', [['reclick', reclickSmoke], ['typingPress', typingPressSmoke]]),
  staged('commandOnly', 'command', [['command', commandSmoke]]),
  staged('themeOnly', 'theme', [['theme', themeSmoke]]),
  staged('detailsOnly', 'details', [['details', detailsSmoke]]),
  staged('outlinesOnly', 'outlines', [['outlines', outlinesSmoke], ['hints', hintsSmoke], ['crop', cropSmoke]]),
  staged('actionsOnly', 'selection-actions', [['actions', actionsSmoke], ['duplicates', duplicateSmoke]]),
  staged('lasersOnly', 'laser', [['laser', laserSmoke]], source),
  suite('erasersOnly', 'eraser', 'gallery=eraser&edgeScrolling=0', [sample('eraser', eraserSmoke, context => [context.manifest.eraserColorOnly])]),
  suite('drawOnly', 'draw-input', 'gallery=draw-input', [sample('draw', drawSmoke)]),
  suite('creationOnly', 'creation', 'gallery=creation&edgeScrolling=0', [sample('creation', creationSmoke)]),
  // The original shared branch prefers selectionSemanticsOnly when both flags
  // are truthy. Their adjacent rows preserve that choice and all other ranks.
  staged('selectionSemanticsOnly', 'selection-semantics', [
    ['selectionSemantics', selectionSemanticsSmoke], ['inputContexts', selectionContextSmoke], ['pick', pickSmoke],
  ]),
  suite('keyboardOnly', 'keyboard', 'count=500', [sample('keyboard', keyboardSmoke)]),
  suite('minimapOnly', 'minimap', 'count=500', [sample('minimap', minimapSmoke)]),
  suite('handlesOnly', 'handles', 'count=500', [sample('handles', handleSmoke)]),
  // The gallery window of the browser regression (#718), in WebKit: each section in a window of its own.
  suite('galleryOnly', 'gallery', 'gallery=shapes', [{
    gallery: async context => (await import('./gallery-smoke.mjs')).gallerySmoke(context),
  }]),
  // The content security gate (#718), in WebKit: tools/content-host-smoke.mjs serves its page, and from
  // an origin of its own the third-party script its pages load, which the window lets through.
  suite('contentSecurityOnly', 'content-security', '', [{
    content: async context => {
      const call = `window.runContentSecurity(${JSON.stringify({ scriptUrl: context.manifest.scriptUrl })})`
      const evidence = await context.window.webContents.executeJavaScript(call)
      // What the browser says of the attacks it refused is kept with the evidence, not counted: what has
      // to be refused is what the probe itself checks, as in the old entry.
      return { ...evidence, said: context.errors.splice(0) }
    },
  }], {
    open: async context => {
      const window = await context.createWindow('content-security'), script = new URL(context.manifest.scriptUrl).origin
      await window.context.route(url => url.origin === script, route => route.continue())
      return { window }
    },
  }),
  suite('cameraOnly', 'camera', 'count=500', [sample('camera', cameraSmoke, () => [{ persistent: true }])], { report: [] }),
]

export function selectNativeSuite(manifest) {
  return suites.find(entry => manifest[entry.flag])
}
