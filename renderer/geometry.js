// The renderer's public geometry entry: pure geometry, no React and no page objects, so it
// also runs on the server. Everything is defined in the renderer's own modules and only
// passed on here, so those modules never need to import this entry back.
export { checkedCamera, canvasToScreen, screenToCanvas } from './camera.js'
export { isHiddenLayer, inHiddenLayer } from './layer-hidden.js'
export { orderedChildren, pointInShape, shapeToPagePoint, pageToShapePoint, getShapePageBounds } from './page-geometry.js'
export { getStrokeGeometry } from './stroke-geometry.js'
export { prepareTextLayout, measureText, getTextLayoutStats } from './text-measure.js'
export { textLayout, layoutText } from './text.js'
export { getShapeTextLayout } from './text-editing-layout.js'
export { getTextLinkAt, pointOnLines } from './text-link-hit.js'
export { getShapeBounds, getShapeBox, getShapeContour, getShapeHit, getWordsBox, pointOnWords } from './bounds.js'
export { pointOnGeoLabel } from './geo-label.js'
export { getConnectionGeometry, getConnectionTarget } from './bounds.js'
export { pathDistance, pointInPolygon, polygonArea } from './shape-hit.js'
export { createConnectionContext, getBoundArrowIds } from './connection-records.js'
export { getHandDrawnContour } from './hand-drawn.js'

export { createSpatialIndex } from './spatial-index.js'
export { getMinimapLayout, minimapToPagePoint, pageToMinimapPoint, hitMinimapViewport } from './minimap-geometry.js'
// The board's paints by colour and theme, also pure data: the interface shows its swatches in them.
export { colorNames, colorPaint } from './palette.js'
// The board's fonts by name, pure data too: the interface shows each font's button in it.
export { canvasFontStyle } from './font-families.js'
