// Geometry needs the same family names, without importing browser loaders or
// asset URLs. Keep each generic fallback aligned with the observed old editor.
export const canvasFonts = Object.freeze({
  draw: '"hiCanvas Draw", "hiCanvas Draw System", sans-serif', sans: '"hiCanvas Sans", sans-serif',
  serif: '"hiCanvas Serif", serif', mono: '"hiCanvas Mono", monospace',
})

export function canvasFontFamily(key) { return canvasFonts[key] || canvasFonts.draw }

// Author Shantell 1.011, C instances fitted against black-box legacy output.
// CSS roles remain 400/700, which the system's fonts that fill in are to have.
export const drawFontAxes = Object.freeze({
  '400/normal': Object.freeze({ wght: 598, ital: 0, INFM: 78, BNCE: 0, SPAC: 0.42114903446518603 }),
  '400/italic': Object.freeze({ wght: 608, ital: 1, INFM: 78, BNCE: 0, SPAC: 0.04366731968538143 }),
  '700/normal': Object.freeze({ wght: 780, ital: 0, INFM: 78, BNCE: 0, SPAC: 0.4735631847820185 }),
  '700/italic': Object.freeze({ wght: 794, ital: 1, INFM: 78, BNCE: 0, SPAC: 0.11716951892431526 }),
})

// The weight a face is registered with. A browser sets a variable font to the asked weight as far as
// the face's own allows, so the hand-drawn one gets its wght from here and only it does: among the
// axes of the text's style WebKit would give it to the system's fonts as well, and Hebrew, Arabic
// and Chinese between hand-drawn letters came out bolder and wider than laid out (#709).
export const canvasFaceWeight = ({ key, weight, style }) => key === 'draw' ? String(drawFontAxes[`${weight}/${style}`].wght) : weight

// The system's Hebrew and Arabic that fill in beside the hand-drawn font, by name. WebKit picks them
// by the weight of the text's own font, and at wght 598 took the bold ones, wider than laid out, so
// words ran into each other (#709). These are the ones it takes beside the sans, and Chromium beside
// both; no other letters are in their range. Upright only: the browser slants them itself.
const systemRanges = [['LucidaGrande', 'U+0590-05FF, U+FB1D-FB4F'], ['GeezaPro', 'U+0600-06FF, U+0750-077F, U+FB50-FDFF, U+FE70-FEFF']]
export const drawSystemFaces = Object.freeze([['400', ''], ['700', '-Bold']].flatMap(([weight, face]) => systemRanges.map(([name, unicodeRange]) =>
  Object.freeze({ family: 'hiCanvas Draw System', source: `local("${name}${face}")`, weight, style: 'normal', unicodeRange }))))

export function canvasFontStyle(font = 'sans', weight = 400, style = 'normal') {
  const { wght, ...axes } = font === 'draw' ? drawFontAxes[`${weight}/${style}`] ?? {} : {}, settings = Object.entries(axes)
  return { fontFamily: canvasFontFamily(font), fontWeight: weight, fontStyle: style, textSpacingTrim: 'space-all', textAutospace: 'no-autospace',
    fontVariationSettings: settings.length ? settings.map(([tag, value]) => `"${tag}" ${value}`).join(', ') : 'normal' }
}
