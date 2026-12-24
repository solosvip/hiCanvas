// Framework-neutral mount: mountCanvasRenderer(element, {store,camera?,pageId?,loadGeneratedFrame?,theme?,language?,reduceMotion?})
// returns setCamera/getCamera, setOverlays, setTheme, setLanguage, setReduceMotion and unmount. language is
// 'zh-cn' or 'en' (the 界面语言, spec #536): the words it draws are in it; its failures say theirs where
// they are shown, through the light entry renderer/words.js (describeRender).
// theme is 'light' or 'dark' and only picks paints: it marks element and is never
// stored with the board. renderCanvasExport takes it too, light unless given.
// setOverlays takes outline/selection/marquee/crop/connection/snap-guides/grid descriptions
// in canvas units; guide points/ticks are rendered with constant CSS thickness.
// An outline has ids, the one hoveredId, labelIds (arrows reduced to the box of
// their label) and groups (dashed boxes); frozen id lists are kept as they
// are, so pass the same list while the selection holds. selection.edges === false
// leaves only its handles.
// A grid has positive spacing in canvas units and paints below the shape world.
// An eraser has shape ids, 0..256 tail points and tailScale (0..1). Preview
// masks both shape passes without editing opacity records; point queries can
// opt into includeTransparent, retaining frame clipping and default visibility.
// Overlay descriptions and camera are copied; mounting/drawing never edits Store.
export { canvasToScreen, screenToCanvas } from './geometry.js'
export { mountCanvasRenderer } from './mount.js'
export { prepareCanvasFonts } from './fonts/prepare.js'
export { checkTextCalibration } from './fonts/calibration.js'
export { canvasFontStyle } from './font-families.js'
export { canvasCursorStyle, canvasCursorKinds } from './cursors.js'
export { loadGeneratedFrame, loadGistFrame } from './content-host.js'
export { mountCanvasMinimap } from './minimap.js'
export { readTextHtml } from './text-schema.js'
export { measureFrameTitle } from './frame-title-measure.js'
export { preflightCanvasExport, renderCanvasExport, CANVAS_EXPORT_LIMITS } from './export.js'
export { readGeneratedPage, captureGeneratedPage } from './export-page.js'
// holdSmallPicture(address, points) → { file, letGo() }: `file` (an atom) holds the address of a small copy to draw a
// picture from in the interface, nothing until there is one (#947).
export { holdSmallPicture } from './picture-copies.js'
// mountSlidePage(element, {store,id,title?,onUnhandledClick?,loading?}) draws one page of a slide set for its show (#447).
export { mountSlidePage } from './slide-page.js'
