import { colorNames, colorPaint } from '../../renderer/geometry.js'

// A colour from another app as the board's nearest one of its thirteen (#613; the user chose it on
// 2026-12-09 for what is pasted from Excalidraw). Written as #rgb or #rrggbb, with or without an alpha,
// which is left aside; any other way of writing it is not read (null).
//
// Compared in OKLab with the board's stroke paints on the light theme. A colour with next to no chroma
// is black, grey or white by how light it is. Any other goes to the colour of nearest hue, and of a
// pair of one hue (red and light red, blue and light blue…) to the one nearer in lightness: that is
// what the weight on lightness picks, tried on Excalidraw's whole palette (tools/excalidraw-colors.test.mjs).
const NEUTRAL_CHROMA = 0.035
const LIGHTNESS_WEIGHT = 3
const DARKEST_GREY = 0.48
const LIGHTEST_GREY = 0.95

const linear = channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
function oklch([red, green, blue]) {
  const [r, g, b] = [red, green, blue].map(value => linear(value / 255))
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const greenRed = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const blueYellow = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  const lightness = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s
  return { lightness, chroma: Math.hypot(greenRed, blueYellow), hue: Math.atan2(blueYellow, greenRed) }
}

function channels(css) {
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(css.trim())?.[1]
  if (!hex) return null
  const digits = hex.length <= 4 ? [...hex.slice(0, 3)].map(digit => digit + digit) : hex.slice(0, 6).match(/../g)
  return digits.map(pair => parseInt(pair, 16))
}

const board = colorNames.map(color => ({ color, ...oklch(channels(colorPaint({ color }, 'light').stroke)) }))
const hued = board.filter(paint => paint.chroma >= NEUTRAL_CHROMA)
const turn = (from, to) => Math.atan2(Math.sin(from - to), Math.cos(from - to))

// { color, neutral } for a colour it can read; neutral when it is black, grey or white.
export function nearestBoardColor(css) {
  const read = channels(css)
  if (!read) return null
  const { lightness, chroma, hue } = oklch(read)
  if (chroma < NEUTRAL_CHROMA) {
    return { color: lightness < DARKEST_GREY ? 'black' : lightness >= LIGHTEST_GREY ? 'white' : 'grey', neutral: true }
  }
  const distance = paint => turn(hue, paint.hue) ** 2 + LIGHTNESS_WEIGHT * (lightness - paint.lightness) ** 2
  return { color: hued.reduce((best, paint) => distance(paint) < distance(best) ? paint : best).color, neutral: false }
}
