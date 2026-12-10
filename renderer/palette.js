import { canvasBackgrounds, cardPaints } from './text-tokens.js'
import { renderFault } from './words.js'

// 对照运行中的旧版画面取色，未参照任何源码：2026-11-25 浅色截图取样，2026-11-30
// 深浅两套逐色重读（合成对象，离屏窗口；画面像素和对象自己的颜色属性逐个相同，
// 浅色的黑、紫两个图案色因此各修正 1 级）。
// These are observed document paints, not application UI tokens. White is drawn
// slightly off-white in the dark theme, and only there do text and paper differ.
const paints = {
  light: {
    black: { note: '#fce19c', stroke: '#1d1d1d', text: '#1d1d1d', solid: '#e8e8e8', semi: '#fcfffe', fill: '#1d1d1d', lined: '#363636', pattern: '#494949' },
    grey: { note: '#c0cad3', stroke: '#9fa8b2', text: '#9fa8b2', solid: '#eceef0', semi: '#fcfffe', fill: '#9fa8b2', lined: '#bbc1c9', pattern: '#bcc3c9' },
    'light-violet': { note: '#dfb0f9', stroke: '#e085f4', text: '#e085f4', solid: '#f5eafa', semi: '#fcfffe', fill: '#e085f4', lined: '#e9abf7', pattern: '#e9acf8' },
    violet: { note: '#db91fd', stroke: '#ae3ec9', text: '#ae3ec9', solid: '#ecdcf2', semi: '#fcfffe', fill: '#ae3ec9', lined: '#be68d4', pattern: '#bd63d3' },
    blue: { note: '#8aa3ff', stroke: '#4465e9', text: '#4465e9', solid: '#dce1f8', semi: '#fcfffe', fill: '#4465e9', lined: '#6580ec', pattern: '#6681ee' },
    'light-blue': { note: '#9bc4fd', stroke: '#4ba1f1', text: '#4ba1f1', solid: '#ddedfa', semi: '#fcfffe', fill: '#4ba1f1', lined: '#7abaf5', pattern: '#6fbbf8' },
    yellow: { note: '#fed49a', stroke: '#f1ac4b', text: '#f1ac4b', solid: '#f9f0e6', semi: '#fcfffe', fill: '#f1ac4b', lined: '#f5c27a', pattern: '#fecb92' },
    orange: { note: '#faa475', stroke: '#e16919', text: '#e16919', solid: '#f8e2d4', semi: '#fcfffe', fill: '#e16919', lined: '#ea8643', pattern: '#f78438' },
    green: { note: '#6fc896', stroke: '#099268', text: '#099268', solid: '#d3e9e3', semi: '#fcfffe', fill: '#099268', lined: '#0bad7c', pattern: '#39a785' },
    'light-green': { note: '#98d08a', stroke: '#4cb05e', text: '#4cb05e', solid: '#dbf0e0', semi: '#fcfffe', fill: '#4cb05e', lined: '#7ec88c', pattern: '#65cb78' },
    'light-red': { note: '#f7a5a1', stroke: '#f87777', text: '#f87777', solid: '#f4dadb', semi: '#fcfffe', fill: '#f87777', lined: '#f99a9a', pattern: '#fe9e9e' },
    red: { note: '#fc8282', stroke: '#e03131', text: '#e03131', solid: '#f4dadb', semi: '#fcfffe', fill: '#e03131', lined: '#e75f5f', pattern: '#e55959' },
    white: { note: '#ffffff', stroke: '#ffffff', text: '#ffffff', solid: '#f5f5f5', semi: '#fcfffe', fill: '#ffffff', lined: '#ffffff', pattern: '#f9f9f9' },
  },
  dark: {
    black: { note: '#2c2c2c', stroke: '#f2f2f2', text: '#f2f2f2', solid: '#2c3036', semi: '#010403', fill: '#f2f2f2', lined: '#ffffff', pattern: '#989898' },
    grey: { note: '#56595f', stroke: '#9398b0', text: '#9398b0', solid: '#33373c', semi: '#010403', fill: '#9398b0', lined: '#8388a5', pattern: '#7c8187' },
    'light-violet': { note: '#762f8e', stroke: '#e599f7', text: '#e599f7', solid: '#383442', semi: '#010403', fill: '#e599f7', lined: '#dc71f4', pattern: '#9770a9' },
    violet: { note: '#5f1c70', stroke: '#ae3ec9', text: '#ae3ec9', solid: '#342938', semi: '#010403', fill: '#ae3ec9', lined: '#8f2fa7', pattern: '#763a8b' },
    blue: { note: '#2a3f98', stroke: '#4f72fc', text: '#4f72fc', solid: '#262d40', semi: '#010403', fill: '#4f72fc', lined: '#3c5cdd', pattern: '#3a4b9e' },
    'light-blue': { note: '#1f5495', stroke: '#4dabf7', text: '#4dabf7', solid: '#2a3642', semi: '#010403', fill: '#4dabf7', lined: '#2793ec', pattern: '#4d7aa9' },
    yellow: { note: '#8a5e1c', stroke: '#ffc034', text: '#ffc034', solid: '#3b352b', semi: '#010403', fill: '#ffc034', lined: '#ffae00', pattern: '#fecb92' },
    orange: { note: '#7c3905', stroke: '#f76707', text: '#f76707', solid: '#3b2e27', semi: '#010403', fill: '#f76707', lined: '#f54900', pattern: '#9f552d' },
    green: { note: '#014429', stroke: '#099268', text: '#099268', solid: '#253231', semi: '#010403', fill: '#099268', lined: '#087856', pattern: '#366a53' },
    'light-green': { note: '#21581d', stroke: '#40c057', text: '#40c057', solid: '#2a3830', semi: '#010403', fill: '#40c057', lined: '#37a44b', pattern: '#4e874e' },
    'light-red': { note: '#7a3333', stroke: '#ff8787', text: '#ff8787', solid: '#3c2b2b', semi: '#010403', fill: '#ff8787', lined: '#ff6666', pattern: '#a56767' },
    red: { note: '#7e201f', stroke: '#e03131', text: '#e03131', solid: '#382726', semi: '#010403', fill: '#e03131', lined: '#c31d1d', pattern: '#8f3734' },
    white: { note: '#eaeaea', stroke: '#f3f3f3', text: '#f3f3f3', solid: '#f5f5f5', semi: '#010403', fill: '#f3f3f3', lined: '#f3f3f3', pattern: '#f9f9f9' },
  },
}

// 13 色合成荧光笔；黑色回退黄色。Background alpha .82 and foreground alpha .35
// form two ordered page layers in both themes.
const highlighters = {
  light: { black: '#fddd00', grey: '#cbe7f1', 'light-violet': '#ff88ff', violet: '#c77cff', blue: '#10acff', 'light-blue': '#00f4ff', yellow: '#fddd00', orange: '#ffa500', green: '#00ffc8', 'light-green': '#65f641', 'light-red': '#ff7fa3', red: '#ff636e', white: '#ffffff' },
  dark: { black: '#d2b700', grey: '#9cb4cb', 'light-violet': '#c400c7', violet: '#9e00ee', blue: '#0079d2', 'light-blue': '#00bdc8', yellow: '#d2b700', orange: '#d07a00', green: '#009774', 'light-green': '#00a000', 'light-red': '#db005b', red: '#de002c', white: '#ffffff' },
}

const frozen = table => Object.freeze(Object.fromEntries(Object.entries(table).map(([theme, set]) => [theme, Object.freeze(set)])))
// The board's thirteen colours, as the paints above list them (a test holds them to the schema's), so
// that the pure geometry entry can hand the paints on without the schema package (#441).
const PALETTES = frozen({
  light: Object.fromEntries(Object.entries(paints.light).map(([name, paint]) => [name, Object.freeze(paint)])),
  dark: Object.fromEntries(Object.entries(paints.dark).map(([name, paint]) => [name, Object.freeze(paint)])),
})
const HIGHLIGHTERS = frozen(highlighters)
// 便签：浅色标签的 black 为纯黑，深色的 black 与正文同色。阴影两套相同，为多张
// 合成便签观测的代表值（原画面随 ID 略变）。画框：底、边线和标题都不随画框颜色变。
const NOTES = frozen({ light: { text: '#000000' }, dark: { text: '#f2f2f2' } })
const FRAMES = frozen({
  light: { fill: '#ffffff', stroke: '#717171', title: '#000000', titleBackground: canvasBackgrounds.light },
  dark: { fill: '#0c0c0c', stroke: '#5c5c5c', title: '#f2f2f2', titleBackground: canvasBackgrounds.dark },
})
export const NOTE_SHADOW = Object.freeze({ near: 'rgba(15,23,31,.6)', far: 'rgba(15,23,31,.4)', inset: 'rgba(15,23,44,.025)' })

// The theme is always named by the caller: a paint that forgot it would stay
// light in the dark without any sign.
export function checkedTheme(value) {
  if (!Object.hasOwn(PALETTES, value)) throw renderFault('theme', 'The theme must be light or dark.')
  return value
}
const set = (tables, theme) => tables[checkedTheme(theme)]
const named = (table, name, fallback) => Object.hasOwn(table, name) ? table[name] : table[fallback]
export const colorPaint = (props, theme) => named(set(PALETTES, theme), props.color, 'black')
// The thirteen colour names, in the order the paints list them.
export const colorNames = Object.freeze(Object.keys(paints.light))
export const highlighterPaint = (props, theme) => named(set(HIGHLIGHTERS, theme), props.color, 'yellow')
export const notePaint = theme => set(NOTES, theme)
export const framePaint = theme => set(FRAMES, theme)
// 书签卡片导出成 SVG，不带页面的样式：取生成好的数值，不经页面上的令牌。
export const cardPaint = theme => set(cardPaints, theme)
export const noteLabelPaint = (props, theme) => props.labelColor === 'black' || !Object.hasOwn(set(PALETTES, theme), props.labelColor) ? notePaint(theme).text : PALETTES[theme][props.labelColor].text
