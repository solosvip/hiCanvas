import { uiTextEn } from '../text-en.js'

// The English of the studio's words (text.js): what the default interface calls each thing
// (ui/text-en.js).
const { tools, stylePanel, navigation, toolbar, preferences, imageToolbar } = uiTextEn

export const studioTextEn = Object.freeze({
  dock: toolbar.name,
  tools: Object.freeze({
    select: tools.select, hand: tools.hand, asset: tools.asset, frame: tools.frame,
    rectangle: tools.rectangle, ellipse: tools.ellipse, triangle: tools.triangle, diamond: tools.diamond, hexagon: tools.hexagon, star: tools.star,
    cloud: tools.cloud, heart: tools.heart, arrow: tools.arrow, line: tools.line,
    draw: tools.draw, highlight: tools.highlight, eraser: tools.eraser, laser: tools.laser, text: tools.text, note: tools.note,
  }),
  color: stylePanel.color, weight: stylePanel.size,
  colors: Object.freeze({
    black: stylePanel.colors.black, grey: stylePanel.colors.grey, red: stylePanel.colors.red, orange: stylePanel.colors.orange,
    yellow: stylePanel.colors.yellow, green: stylePanel.colors.green, blue: stylePanel.colors.blue, violet: stylePanel.colors.violet,
  }),
  weights: stylePanel.sizes,
  sizes: stylePanel.sizes,
  fills: Object.freeze({ none: stylePanel.fills.none, solid: stylePanel.fills.solid }),
  zoom: imageToolbar.zoom, zoomAt: navigation.zoom, minimap: navigation.minimap, map: 'Minimap',
  zoomRows: Object.freeze({
    'zoom-in': navigation.actions['zoom-in'], 'zoom-out': navigation.actions['zoom-out'],
    'reset-zoom': navigation.actions['reset-zoom'], 'fit-all': navigation.actions['fit-all'], 'fit-selection': navigation.actions['fit-selection'],
  }),
  showTools: preferences.leaveFocus,
})
