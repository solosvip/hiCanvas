import { measureText, layoutText } from '../../renderer/geometry.js'
import { canvasFontStyle } from '../../renderer/index.js'
import { graphemeSegments } from 'unicode-segmenter/grapheme'
import { textLayoutCorpus, textFaces, widthSamples, wrapSamples } from './text-layout-corpus.js'
import { variableReference } from './text-variable-reference.js'
import { comparable, ownLetters, rounding } from './on-linux.js'

const check = (condition, message) => { if (!condition) throw new Error(message) }
// WebKit draws a letter followed by U+FE0F with the system font, so e + U+0301 + U+FE0F is painted
// narrower or wider than the model, which keeps the face's own e (#709: no ordinary text has it, and the
// model takes no table of system fonts for it). Only this cluster is let through: its line is held
// without it like every other, and the cluster itself to what was measured on macOS 26 (2026-12-22),
// |model − painted| per font pixel, the same at 18, 24 and 44px (up to 5.37px, serif bold at 44px).
const webKit = !/\bChrome\//.test(globalThis.navigator?.userAgent ?? '')
// WebKit sizes a line's box piece by piece between the places it could break, so the kerning across one is
// missing from the box ("?a" in the draw face: 4.8px wider at 72px), while what it paints is kerned, as
// wide as the model says (#718). keep-all leaves a line measured for its width in one piece.
const widthBreak = webKit ? 'keep-all' : 'normal'
const systemDrawn = 'e\u0301\uFE0F'
const systemDrawnApart = {
  'draw 400 normal': .0525, 'draw 400 italic': .0505, 'draw 700 normal': .0778, 'draw 700 italic': .0778,
  'sans 400 italic': .0447, 'sans 700 normal': .0057, 'sans 700 italic': .0417,
  'serif 400 normal': .1032, 'serif 400 italic': .0162, 'serif 700 normal': .1222, 'serif 700 italic': .0352, mono: .0025,
}
// A hard break ends its line by itself; only the soft breaks are read from where the page put each
// grapheme. WebKit gives a newline's own box the next line's top, so reading it too added an empty
// line after each one (#709).
function nativeLines(element, text) {
  element.textContent = text + (text.endsWith('\n') ? '\u200b' : '')
  const node = element.firstChild, lines = []
  if (!node) return ['']
  let line = null, top = null
  for (const { segment, index } of graphemeSegments(element.textContent)) {
    if (segment === '\n') {
      lines.push(line ?? '')
      line = null
      continue
    }
    const range = document.createRange(); range.setStart(node, index); range.setEnd(node, index + segment.length)
    const boxes = [...range.getClientRects()]
    const rect = boxes.filter(box => box.height && box.width).at(-1) || boxes.filter(box => box.height).at(-1) || range.getBoundingClientRect()
    if (line !== null && rect.top !== top) {
      lines.push(line)
      line = null
    }
    line = (line ?? '') + segment
    top = rect.top
  }
  lines.push(line ?? '')
  return lines.map(value => value.replace(/\u200b$/, ''))
}

export function runTextLayoutProbe(expected) {
  const actual = textLayoutCorpus(measureText, layoutText)
  check(JSON.stringify(actual) === JSON.stringify(expected), '浏览器与Node的336项宽度／208项换行未逐位相同')
  const probe = document.createElement('div'), widths = [], wraps = [], calibration = [], variable = [], clusters = []
  Object.assign(probe.style, { position: 'absolute', left: '-20000px', top: 0, margin: 0, padding: 0, lineHeight: '1.35', wordBreak: 'normal', overflowWrap: 'break-word', lineBreak: 'normal', tabSize: '2', letterSpacing: 'normal', textSpacingTrim: 'space-all', textAutospace: 'no-autospace' })
  document.body.append(probe)
  const measured = (text, face) => {
    probe.textContent = text
    const nativeWidth = probe.getBoundingClientRect().width, predicted = measureText(text, face).width
    return { nativeWidth, predicted, error: predicted - nativeWidth, rounding: rounding(text) }
  }
  try {
    for (const face of textFaces) {
      Object.assign(probe.style, canvasFontStyle(face.font, face.weight, face.style))
      probe.style.whiteSpace = 'pre'; probe.style.width = 'max-content'; probe.style.wordBreak = widthBreak
      for (const sample of widthSamples) for (const size of [18, 24, 44]) {
        probe.style.fontSize = size + 'px'
        const letters = ownLetters(sample.text), apart = webKit && letters.includes(systemDrawn), text = apart ? letters.replace(systemDrawn, '') : letters
        widths.push({ ...face, kind: sample.kind, size, ...measured(text, { ...face, size }) })
        if (!apart) continue
        const perPixel = systemDrawnApart[`${face.font} ${face.weight} ${face.style}`] ?? systemDrawnApart[face.font] ?? 0
        clusters.push({ ...face, size, ...measured(systemDrawn, { ...face, size }), limit: perPixel * size + .05 })
      }
      probe.style.fontSize = '24px'
      for (const sample of ['𠀀', '𠮷', '❤', '天', 'あ', 'ｱ', '한', '😀', '。'].filter(comparable)) {
        probe.textContent = sample; calibration.push({ ...face, sample, width: probe.getBoundingClientRect().width })
      }
      if (face.font === 'sans' && face.weight === 400 && face.style === 'normal') {
        for (const size of [4, 8, 10, 11, 12, 12.25, 13, 14, 15, 15.5, 16, 16.25, 17, 17.5, 18, 18.25, 19, 19.5, 20, 20.5, 21, 21.5, 22, 22.5, 23, 23.5, 23.9, 24, 24.1, 26, 28, 32, 36, 44]) {
          probe.style.fontSize = size + 'px'
          for (const sample of ['👨‍👩‍👧‍👦', '😀'].filter(comparable)) {
            probe.textContent = sample; calibration.push({ ...face, size, sample, width: probe.getBoundingClientRect().width })
          }
        }
      }
      probe.style.width = '240px'; probe.style.whiteSpace = 'pre-wrap'; probe.style.wordBreak = 'normal'; probe.contentEditable = 'true'
      const cases = [...[18, 24, 44].map(size => ({ ...widthSamples.find(s => s.kind === 'long'), size })), ...wrapSamples.map(s => ({ ...s, size: 24 }))]
      for (const sample of cases) {
        probe.style.fontSize = sample.size + 'px'
        const native = nativeLines(probe, sample.text), predicted = layoutText(sample.text, { ...face, size: sample.size, width: 240 }).lines.map(line => line.text)
        wraps.push({ ...face, kind: sample.kind, size: sample.size, native, predicted, match: JSON.stringify(native) === JSON.stringify(predicted) })
      }
      probe.removeAttribute('contenteditable')
    }
    probe.style.width = 'max-content'; probe.style.whiteSpace = 'pre'; probe.style.wordBreak = widthBreak
    for (const { text, width: reference, ...face } of variableReference) {
      Object.assign(probe.style, canvasFontStyle('draw', face.weight, face.style))
      probe.style.fontSize = face.size + 'px'; probe.textContent = text
      const nativeWidth = probe.getBoundingClientRect().width, predicted = measureText(text, { ...face, font: 'draw' }).width
      variable.push({ ...face, text, nativeWidth, reference, predicted, error: predicted - nativeWidth })
    }
  } finally { probe.remove() }
  const maxWidthError = Math.max(...widths.map(row => Math.abs(row.error)))
  const max24WidthError = Math.max(...widths.filter(row => row.size === 24).map(row => Math.abs(row.error)))
  const widthsOver = widths.filter(row => Math.abs(row.error) >= (row.size === 24 ? .1 : .2) + row.rounding).slice(0, 2)
  const sizes = calibration.filter(row => row.size)
  check(!widthsOver.length, `文字自然宽度超出已校准误差：24px=${max24WidthError}，全部=${maxWidthError}；${JSON.stringify(widthsOver)}；${JSON.stringify(sizes)}`)
  const clustersOver = clusters.filter(row => Math.abs(row.error) > row.limit)
  check(!clustersOver.length, `系统字体画的那一簇超出实测偏差：${JSON.stringify(clustersOver.slice(0, 4))}`)
  const maxVariableError = Math.max(...variable.map(row => Math.abs(row.error)))
  const variableOver = variable.filter(row => Math.abs(row.error) >= .05 + rounding(row.text))
  check(!variableOver.length, `C四种样式的100项实际浏览器宽度误差超过0.05px：${maxVariableError}；${JSON.stringify(variableOver)}`)
  const calibrationErrors = calibration.map(row => ({ ...row, predicted: measureText(row.sample, { ...row, size: row.size || 24 }).width }))
  const maxCalibrationError = Math.max(...calibrationErrors.map(row => Math.abs(row.predicted - row.width)))
  check(maxCalibrationError < .1, `系统后备字／emoji字号校准偏差：${JSON.stringify(calibrationErrors.filter(row => Math.abs(row.predicted - row.width) >= .1))}`)
  const counts = { widths: actual.widths.length, wraps: actual.wraps.length, uncalibrated: actual.uncalibrated }
  const errors = { maxWidthError, max24WidthError, maxVariableError, maxCalibrationError }
  return { bitExact: true, ...counts, ...errors, variable, nativeWidths: widths, nativeWraps: wraps, calibration, clusters }
}
