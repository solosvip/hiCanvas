import { canvasFontStyle } from '../font-families.js'
import { fallbackAdvance, FALLBACK_UNITS } from '../text-fallback.js'
import { textEngine } from '../text-measure.js'

const faces = ['sans', 'serif', 'mono', 'draw'].flatMap(font => [400, 700].flatMap(weight =>
  ['normal', 'italic'].map(style => ({ font, weight, style }))))
const samples = ['天', 'あ', 'ｱ', '한', '😀', '。'], checked = new WeakSet()

// Synthetic class probes only: never log document text or user font files.
function measure(target, { font, weight, style }) {
  const probe = target.createElement('span')
  Object.assign(probe.style, {
    position: 'absolute', left: '-10000px', top: 0, width: 'max-content', whiteSpace: 'pre', fontSize: '24px', ...canvasFontStyle(font, weight, style),
  })
  ;(target.body || target.documentElement).append(probe)
  try {
    return samples.map(sample => {
      probe.textContent = sample
      const actual = probe.getBoundingClientRect().width, expected = fallbackAdvance(sample, { font, style, engine: textEngine() }) * 24 / FALLBACK_UNITS
      return { font, weight, style, sample, actual, expected }
    }).filter(({ actual, expected }) => Math.abs(actual - expected) > .5)
  } finally { probe.remove() }
}

// Whether the system's fonts measure as the layout takes them to (text-fallback.js). Called once the board is there, not
// before: finding a system font for every sample takes a tenth of a second on a Mac, and the board stood waiting for it
// (#906). Once per document, a face at a time, so that a hand on the board does not feel it either.
export async function checkTextCalibration(target, { onWarning, pause = ms => new Promise(done => { setTimeout(done, ms) }) } = {}) {
  if (checked.has(target)) return []
  checked.add(target)
  const warnings = []
  await pause(2000)
  for (const face of faces) {
    warnings.push(...measure(target, face))
    await pause(100)
  }
  if (warnings.length) {
    const diagnostic = { kind: 'text-layout-calibration', warnings }
    target.defaultView.console.warn('hiCanvas: the system fonts measure more than 0.5px off the board’s; check the font versions on this computer.', diagnostic)
    // The host owns persistent logging. A failed logger must not stop anything.
    const unsaved = error => target.defaultView.console.warn('hiCanvas: the text calibration log could not be saved.', error)
    if (onWarning) void Promise.resolve().then(() => onWarning(diagnostic)).catch(unsaved)
  }
  return warnings
}
