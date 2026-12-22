import { canvasFontFaces } from './manifest.js'
import { canvasFaceWeight, canvasFontStyle, drawSystemFaces } from '../font-families.js'
import { prepareTextLayout } from '../text-measure.js'
import { checkTextCalibration } from './calibration.js'
import { renderError, saidOf } from '../words.js'

const preparations = new WeakMap()
// Whose text placement the layout follows: Chromium's in Electron, until it goes (#624);
// WebKit's in the shell and anywhere else (#709).
const engineOf = target => /\bChrome\//.test(target.defaultView?.navigator?.userAgent ?? '') ? 'chromium' : 'webkit'

// Call before mounting. Layout must never measure a transient system fallback
// while the local faces are still loading. Failure is retryable per document.
export function prepareCanvasFonts(target = globalThis.document, { onWarning } = {}) {
  const Face = target?.defaultView?.FontFace
  if (!Face || !target.fonts?.add || !target.fonts?.delete) throw renderError('fonts.unsupported')
  if (preparations.has(target)) return preparations.get(target)
  const added = []
  const fetched = new Map()
  const pending = Promise.all(canvasFontFaces.map(async source => {
    const { family, url, weight, style, key } = source
    if (!fetched.has(url.href)) fetched.set(url.href, target.defaultView.fetch(url.href).then(async response => {
      if (!response.ok) throw renderError('fonts.missing')
      return new Uint8Array(await response.arrayBuffer())
    }))
    const bytes = await fetched.get(url.href)
    const { fontVariationSettings: variationSettings } = canvasFontStyle(key, Number(weight), style)
    const face = await new Face(family, bytes, { weight: canvasFaceWeight(source), style, variationSettings }).load()
    return { source: { ...source, bytes }, face }
  })).then(async prepared => {
      const engine = engineOf(target)
      prepareTextLayout(prepared.map(item => item.source), { engine })
      // A computer without them goes on with what its system picks.
      const system = engine === 'webkit' ? drawSystemFaces.map(({ family, source, ...as }) => new Face(family, source, as).load().catch(() => null)) : []
      const faces = [...prepared.map(item => item.face), ...(await Promise.all(system)).filter(Boolean)]
      for (const face of faces) { target.fonts.add(face); added.push(face) }
      if (target.createElement) checkTextCalibration(target, onWarning)
    }).catch(error => {
      for (const face of added) target.fonts.delete(face)
      preparations.delete(target)
      throw renderError('fonts.failed', [saidOf(error)], { cause: error })
    })
  preparations.set(target, pending)
  return pending
}
