import { renderFault } from './words.js'
// What the lines, handles and hints on the board are painted with. Read when there
// is something to draw: hosts which only show boards load no editing tokens.
const colors = { color: 'selection', handleFill: 'handle-fill', pointFill: 'point-fill', halo: 'halo', anchor: 'anchor' }
const lengths = {
  stroke: 'outline-stroke', dash: 'outline-dash', period: 'outline-period', hint: 'hint-stroke',
  corner: 'corner-size', point: 'point-radius', pointSmall: 'point-radius-small', haloRadius: 'halo-radius', haloSmall: 'halo-radius-small', haloTouch: 'halo-radius-touch',
  cropWidth: 'crop-width', cropArm: 'crop-arm', cropBar: 'crop-bar',
  rotateOffset: 'touch-rotate-offset', rotateRadius: 'touch-rotate-radius', barWidth: 'touch-bar-width', barLength: 'touch-bar-length',
  anchorStroke: 'anchor-stroke', anchorInset: 'anchor-inset', anchorCross: 'anchor-cross', anchorRing: 'anchor-ring',
}
export function readOverlayTokens(element) {
  const style = element.ownerDocument.defaultView.getComputedStyle(element), value = {}
  for (const [key, name] of Object.entries(colors)) value[key] = style.getPropertyValue(`--color-overlay-${name}`).trim()
  for (const [key, name] of Object.entries(lengths)) value[key] = parseFloat(style.getPropertyValue(`--spacing-overlay-${name}`))
  if (Object.keys(colors).some(key => !value[key]) || Object.keys(lengths).some(key => !(value[key] > 0))) {
    throw renderFault('overlays', 'Outlines need valid colour and width design tokens.')
  }
  return Object.freeze(value)
}
