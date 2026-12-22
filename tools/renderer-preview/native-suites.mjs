import { focusSmoke } from './focus-smoke.mjs'
import { prepareSlidesProbe, slidesSmoke } from './slides-smoke.mjs'
import { frameSmoke } from './frame-smoke.mjs'
import { prepareVideoProbe, videoSmoke } from './video-smoke.mjs'
import { videoFramesSmoke } from './video-frames-smoke.mjs'
import { mediaCleanupSmoke } from './media-cleanup-smoke.mjs'
import { imageImportSmoke, prepareImageProbe } from './image-smoke.mjs'
import { svgImportSmoke, svgSecuritySmoke } from './svg-smoke.mjs'
import { snappingSmoke } from './snapping-smoke.mjs'
import { noteSmoke } from './note-smoke.mjs'
import { connectionSmoke } from './connection-smoke.mjs'
import { targetsSmoke } from './targets-smoke.mjs'
import { placesSmoke } from './places-smoke.mjs'
import { elbowSmoke } from './elbow-smoke.mjs'
import { textEditingSmoke } from './text-editing-smoke.mjs'
import { richTextSmoke } from './rich-text-smoke.mjs'
import { prepareTextFormatProbe, textFormatSmoke } from './text-format-smoke.mjs'
import { reclickSmoke } from './reclick-smoke.mjs'
import { typingPressSmoke } from './typing-press-smoke.mjs'
import { commandSmoke } from './command-smoke.mjs'
import { themeSmoke } from './theme-smoke.mjs'
import { detailsSmoke } from './details-smoke.mjs'
import { hintsSmoke } from './hints-smoke.mjs'
import { cropSmoke } from './crop-smoke.mjs'
import { outlinesSmoke } from './outlines-smoke.mjs'
import { actionsSmoke } from './actions-smoke.mjs'
import { duplicateSmoke } from './duplicate-smoke.mjs'
import { laserSmoke } from './laser-smoke.mjs'
import { eraserSmoke } from './eraser-smoke.mjs'
import { drawSmoke } from './draw-smoke.mjs'
import { creationSmoke } from './creation-smoke.mjs'
import { selectionSemanticsSmoke } from './selection-semantics-smoke.mjs'
import { pickSmoke } from './pick-smoke.mjs'
import { keyboardSmoke } from './keyboard-smoke.mjs'
import { minimapSmoke } from './minimap-smoke.mjs'
import { handleSmoke } from './handle-smoke.mjs'
import { cameraSmoke } from './camera-smoke.mjs'
import { bookmarkMediaSmoke, prepareBookmarkMediaProbe } from './bookmark-media-smoke.mjs'

const sample = (key, run, args = () => []) => ({
  [key]: context => run(context.window, context.manifest.output, ...args(context)),
})
// The engine a sample runs in, for those that read pixels the two draw differently (#622).
const engineOf = context => [context.engine]
const suite = (flag, key, query, samples, options = {}) => ({ flag, key, query, samples, report: ['runtime'], ...options })
const source = { report: ['runtime', 'sourceHash'] }

// The order is the priority: a manifest with two flags takes the earlier row's.
const suites = [
  suite('resourceConflictsOnly', 'resource-conflicts', 'gallery=image-import&edgeScrolling=0&reduceMotion=1&resourceConflicts=1', [{
    resourceConflicts: async context => (await import('./resource-conflicts-smoke.mjs')).resourceConflictsSmoke(context.window, context.manifest.output, context.prepared, context.manifest.url),
  }], {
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
  suite('flattenOnly', 'flatten', 'gallery=flatten&case=static&edgeScrolling=0', [{ flatten: async context => (await import('./flatten-smoke.mjs')).flattenSmoke(context.window, context.manifest.output, context.prepared) }], {
    open: async context => (await import('./flatten-smoke.mjs')).prepareFlattenProbe(context),
    ...source, guardCalls: context => context.prepared.blocked,
  }),
  suite('shapeLinksOnly', 'shape-links', 'gallery=shape-links&edgeScrolling=0', [{
    shapeLinks: async context => (await import('./shape-links-smoke.mjs')).shapeLinksSmoke(context.window, context.manifest.output, context.prepared),
  }], {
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
  suite('embedsOnly', 'embeds', 'gallery=embed-editing&edgeScrolling=0', [{
    embeds: async context => {
      const { embedsSmoke } = await import('./embeds-smoke.mjs'), { gistSecuritySmoke } = await import('./gist-security-smoke.mjs')
      return embedsSmoke(context.window, context.manifest.output, context.prepared, { createWindow: context.createWindow, runGist: gistSecuritySmoke })
    },
  }], {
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
  suite('focusOnly', 'focus-keys', 'gallery=focus-keys&edgeScrolling=0', [sample('focus', focusSmoke)], source),
  suite('slidesOnly', 'slides', 'gallery=slides&edgeScrolling=0', [{
    ...sample('slides', slidesSmoke), guards: context => context.prepared.negative,
  }], {
    // In WebKit only (#622): its guard goes in through the window's context (slides-smoke.mjs).
    ...source, prepare: context => prepareSlidesProbe(context.window),
    guardCalls: context => context.prepared.calls,
  }),
  suite('framesOnly', 'frames', 'gallery=frame-interaction&edgeScrolling=0', [sample('frames', frameSmoke)]),
  // Its SVG security sample opens a window of its own that counts every request (an audit), as the
  // legacy branch did; the image window stays the one a failure pictures.
  suite('imagesOnly', 'image-import', 'gallery=image-import&edgeScrolling=0', [
    sample('images', imageImportSmoke, context => [context.manifest.imageFiles]),
    {
      ...sample('svg', svgImportSmoke, context => [context.manifest.imageFiles, context.engine]),
      svgSecurity: ({ createWindow, manifest }) => svgSecuritySmoke(createWindow, new URL(manifest.url).origin, manifest.svgSecurity, manifest.output),
    },
    sample('mediaCleanup', mediaCleanupSmoke, context => [context.manifest.imageFiles]),
  ], {
    prepare: context => prepareImageProbe(context.window, context.clipboard),
    guardKey: 'clipboardCalls', guardCalls: context => context.prepared.clipboardCalls,
  }),
  // The first frames alone, in WebKit (#661): video-check.mjs --frames.
  suite('videoFramesOnly', 'video-frames', 'gallery=videos&edgeScrolling=0', [
    sample('videoFrames', videoFramesSmoke, context => [context.manifest.videoFiles]),
  ], {
    prepare: context => prepareVideoProbe(context.window),
  }),
  suite('videosOnly', 'videos', 'gallery=videos&edgeScrolling=0', [
    sample('videos', videoSmoke, context => [context.manifest.videoFiles, context.engine]),
    sample('mediaCleanup', mediaCleanupSmoke, context => [context.manifest.videoFiles, 'video']),
  ], { prepare: context => prepareVideoProbe(context.window) }),
  suite('snappingOnly', 'snapping', 'gallery=snapping&snapping=1&edgeScrolling=0', [sample('snapping', snappingSmoke)]),
  suite('notesOnly', 'note-editing', 'gallery=note-editing&edgeScrolling=0', [sample('notes', noteSmoke)]),
  suite('connectionsOnly', 'connection-editing', 'gallery=connection-editing&edgeScrolling=0', [sample('connections', connectionSmoke), sample('targets', targetsSmoke), sample('places', placesSmoke), sample('elbow', elbowSmoke)], { shares: true }),
  suite('textEditingOnly', 'text-editing', 'gallery=text-editing&edgeScrolling=0', [sample('textEditing', textEditingSmoke), sample('richText', richTextSmoke)]),
  suite('textFormatOnly', 'text-format', 'gallery=text-format&edgeScrolling=0', [sample('textFormat', textFormatSmoke, context => [context.prepared])], { prepare: context => prepareTextFormatProbe(context.window) }),
  suite('typingOnly', 'typing', 'gallery=text-format&edgeScrolling=0', [...[1, 2, 3].map(part => sample(`reclick${part}`, reclickSmoke, () => [part])), ...[1, 2, 3, 4].map(part => sample(`typingPress${part}`, typingPressSmoke, () => [part]))], { shares: true }),
  suite('commandOnly', 'command', 'gallery=text-format&edgeScrolling=0', [sample('command', commandSmoke)]),
  suite('themeOnly', 'theme', 'gallery=theme&theme=light&edgeScrolling=0', [sample('theme', themeSmoke)]),
  suite('detailsOnly', 'details', 'gallery=details&theme=light&edgeScrolling=0', [sample('details', detailsSmoke)]),
  suite('outlinesOnly', 'outlines', 'gallery=outlines&theme=light&edgeScrolling=0', [
    sample('outlines', outlinesSmoke, engineOf), sample('hints', hintsSmoke, engineOf), sample('crop', cropSmoke, engineOf),
  ], { shares: true }),
  suite('actionsOnly', 'selection-actions', 'gallery=selection-actions&edgeScrolling=0&reduceMotion=1', [sample('actions', actionsSmoke), sample('duplicates', duplicateSmoke)]),
  suite('lasersOnly', 'laser', 'gallery=laser&edgeScrolling=0', [sample('laser', laserSmoke)], source),
  suite('erasersOnly', 'eraser', 'gallery=eraser&edgeScrolling=0', [sample('eraser', eraserSmoke, context => [context.manifest.eraserColorOnly])]),
  suite('drawOnly', 'draw-input', 'gallery=draw-input', [sample('draw', drawSmoke)]),
  suite('creationOnly', 'creation', 'gallery=creation&edgeScrolling=0', [sample('creation', creationSmoke)]),
  // The original shared branch prefers selectionSemanticsOnly when both flags
  // are truthy. Their adjacent rows preserve that choice and all other ranks.
  suite('selectionSemanticsOnly', 'selection-semantics', 'gallery=selection-semantics', [sample('selectionSemantics', selectionSemanticsSmoke), sample('pick', pickSmoke)], { shares: true }),
  suite('keyboardOnly', 'keyboard', 'count=500', [sample('keyboard', keyboardSmoke)]),
  suite('minimapOnly', 'minimap', 'count=500', [sample('minimap', minimapSmoke)]),
  suite('handlesOnly', 'handles', 'count=500', [{
    ...sample('handles', handleSmoke),
    // Layouts are counted by Chromium's Performance domain: the count-500 section of the browser
    // regression counts them, a WebKit run has none to count (#728).
    cameraLayout: context => context.engine === 'webkit' ? null : context.cameraLayoutProbe(true),
  }]),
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
