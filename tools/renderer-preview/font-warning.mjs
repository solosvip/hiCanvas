import { appendFile, mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { jsonBody, requireLocalRequest } from '../../server/local-request.mjs'

// The page's text layout calibration posts here when this machine's fonts do not measure
// as expected, as on a machine without Chinese fonts (tools/renderer-preview/main.js).
// Both preview hosts take it alike (#347): the interactive one had no such route, so its
// pages got 404 and the warning was lost. Only what a calibration can say is kept, one
// line each, in .scratch/renderer-font-calibration.log.
export const fontWarningPath = '/__renderer_font_warning'
const fonts = ['sans', 'serif', 'mono', 'draw'], samples = ['天', 'あ', 'ｱ', '한', '😀', '。']
export function validFontWarning(data) {
  return data?.kind === 'text-layout-calibration' && Array.isArray(data.warnings) && data.warnings.length <= 96
    && data.warnings.every(w => fonts.includes(w?.font) && [400, 700].includes(w.weight) && ['normal', 'italic'].includes(w.style) && samples.includes(w.sample) && Number.isFinite(w.actual) && Number.isFinite(w.expected))
}
export async function takeFontWarning(request, response, root, now = () => new Date()) {
  try {
    requireLocalRequest(request)
    if (request.method !== 'POST') { response.writeHead(405); response.end(); return }
    const data = await jsonBody(request)
    if (!validFontWarning(data)) throw new Error('Invalid calibration data')
    await mkdir(resolve(root, '.scratch'), { recursive: true })
    await appendFile(resolve(root, '.scratch/renderer-font-calibration.log'), JSON.stringify({ at: now().toISOString(), ...data }) + '\n')
    response.writeHead(204); response.end()
  } catch { response.writeHead(400); response.end() }
}
