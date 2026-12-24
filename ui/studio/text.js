import { uiText } from '../text.js'

// Everything the studio interface says (#946), 简体中文, the original; text-en.js has the English under
// the same names. The words are those of the approved prototype; where the default interface says the
// same thing the same way they are taken from its table (ui/text.js), not written again. Read through
// language.js.
const { tools, stylePanel, navigation, toolbar } = uiText

export const studioText = Object.freeze({
  // The tools at the foot of the board.
  dock: toolbar.name,
  tools: Object.freeze({
    select: tools.select, hand: '抓手', asset: '放图片', frame: tools.frame,
    rectangle: tools.rectangle, ellipse: '圆形', triangle: tools.triangle, diamond: tools.diamond, hexagon: tools.hexagon, star: tools.star,
    cloud: '云朵', heart: tools.heart, arrow: tools.arrow, line: tools.line,
    draw: tools.draw, highlight: tools.highlight, eraser: tools.eraser, laser: tools.laser, text: '文字', note: tools.note,
  }),
  // What is chosen beside them for what is about to be drawn. Of words and notes it is a size, of the
  // rest a weight.
  color: stylePanel.color, weight: '粗细',
  colors: Object.freeze({ black: '墨黑', grey: '灰', red: '朱红', orange: '橙', yellow: '黄', green: '绿', blue: '蓝', violet: '紫' }),
  weights: Object.freeze({ s: '细', m: '中', l: '粗', xl: '特粗' }),
  sizes: stylePanel.sizes,
  fills: Object.freeze({ none: '不填', solid: '填实' }),
  // The bottom left.
  zoom: '缩放', zoomAt: navigation.zoom, minimap: '小地图', map: '小地图',
  zoomRows: Object.freeze({
    'zoom-in': navigation.actions['zoom-in'], 'zoom-out': navigation.actions['zoom-out'],
    'reset-zoom': '缩放到 100%', 'fit-all': '看全部内容', 'fit-selection': '看选中的',
  }),
  // What 专注模式 leaves.
  showTools: '显示工具',
})
