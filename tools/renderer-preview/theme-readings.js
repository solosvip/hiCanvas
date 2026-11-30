// The running legacy board, 2026-11-30: one synthetic object per colour and fill,
// both themes, offscreen. Painted pixels, not settings: colour, stroke (and text
// and full fill), solid, lined, pattern, note, highlighter.
const readings = {
  light: `
    black #1d1d1d #e8e8e8 #363636 #494949 #fce19c #fddd00
    grey #9fa8b2 #eceef0 #bbc1c9 #bcc3c9 #c0cad3 #cbe7f1
    light-violet #e085f4 #f5eafa #e9abf7 #e9acf8 #dfb0f9 #ff88ff
    violet #ae3ec9 #ecdcf2 #be68d4 #bd63d3 #db91fd #c77cff
    blue #4465e9 #dce1f8 #6580ec #6681ee #8aa3ff #10acff
    light-blue #4ba1f1 #ddedfa #7abaf5 #6fbbf8 #9bc4fd #00f4ff
    yellow #f1ac4b #f9f0e6 #f5c27a #fecb92 #fed49a #fddd00
    orange #e16919 #f8e2d4 #ea8643 #f78438 #faa475 #ffa500
    green #099268 #d3e9e3 #0bad7c #39a785 #6fc896 #00ffc8
    light-green #4cb05e #dbf0e0 #7ec88c #65cb78 #98d08a #65f641
    light-red #f87777 #f4dadb #f99a9a #fe9e9e #f7a5a1 #ff7fa3
    red #e03131 #f4dadb #e75f5f #e55959 #fc8282 #ff636e
    white #ffffff #f5f5f5 #ffffff #f9f9f9 #ffffff #ffffff
  `,
  dark: `
    black #f2f2f2 #2c3036 #ffffff #989898 #2c2c2c #d2b700
    grey #9398b0 #33373c #8388a5 #7c8187 #56595f #9cb4cb
    light-violet #e599f7 #383442 #dc71f4 #9770a9 #762f8e #c400c7
    violet #ae3ec9 #342938 #8f2fa7 #763a8b #5f1c70 #9e00ee
    blue #4f72fc #262d40 #3c5cdd #3a4b9e #2a3f98 #0079d2
    light-blue #4dabf7 #2a3642 #2793ec #4d7aa9 #1f5495 #00bdc8
    yellow #ffc034 #3b352b #ffae00 #fecb92 #8a5e1c #d2b700
    orange #f76707 #3b2e27 #f54900 #9f552d #7c3905 #d07a00
    green #099268 #253231 #087856 #366a53 #014429 #009774
    light-green #40c057 #2a3830 #37a44b #4e874e #21581d #00a000
    light-red #ff8787 #3c2b2b #ff6666 #a56767 #7a3333 #db005b
    red #e03131 #382726 #c31d1d #8f3734 #7e201f #de002c
    white #f3f3f3 #f5f5f5 #f3f3f3 #f9f9f9 #eaeaea #ffffff
  `,
}
export const themeReadings = theme => readings[theme].trim().split('\n').map(line => { const [color, ink, solid, lined, pattern, note, highlighter] = line.trim().split(' '); return { color, ink, solid, lined, pattern, note, highlighter } })
// Paper under semi and pattern fills, the board, and the frame, whatever its colour.
export const themePaper = { light: '#fcfffe', dark: '#010403' }
export const themeBoard = { light: '#f9fafb', dark: '#101011' }
export const themeFrame = { light: { fill: '#ffffff', stroke: '#717171', title: '#000000', titleBackground: '#f9fafb' }, dark: { fill: '#0c0c0c', stroke: '#5c5c5c', title: '#f2f2f2', titleBackground: '#101011' } }
// Bookmark cards and what stands for a missing picture or video.
export const themeCard = {
  light: { background: '#fcfcfc', border: '#ffffff', ink: '#2e2e2e', line: '#e8e8e8', muted: '#0000000b', copy: '#00000005' },
  dark: { background: '#202025', border: '#353442', ink: '#d9d9d9', line: '#33333d', muted: '#ffffff0d', copy: '#ffffff05' },
}
export const themePlaceholder = { light: { surface: '#edf0f2', border: '#e7ebee', ink: '#6e7477' }, dark: { surface: '#1a1a1c', border: '#171a1c', ink: '#bdc0c2' } }
