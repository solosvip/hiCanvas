// The old editor's readings the window check's parts are held to (host-old-readings.json, one set per system, since words
// are as wide as its fonts make them: the Mac's and the cloud's Linux), and how a look is set against one.
//
// Those readings were taken in Electron. WebKit lays the same words out a pixel or two from where
// Chromium did, and writes some values its own way ("system-ui" as BlinkMacSystemFont, 16.8px as
// 16.799999px): a look is held to the old one within 2 pixels, its values read alike. The interface's
// Chinese face leads every font list now (src/styles/fonts.css, #708); the old app had none.
import { readFileSync } from 'node:fs'

export const old = JSON.parse(readFileSync(new URL('./host-old-readings.json', import.meta.url), 'utf8'))[process.platform]
if (!old) throw new Error(`没有旧编辑器在 ${process.platform} 上的读数（host-old-readings.json 只有 darwin、linux）。`)

const near = 2
const written = text => text.replaceAll('"', '').replaceAll('hiCanvas CJK, ', '').replaceAll('BlinkMacSystemFont', 'system-ui')
  .replace(/\d+\.\d+/g, n => String(Math.round(n * 10) / 10))
export function unlike(actual, expected, at = '') {
  if (typeof actual === 'number' && typeof expected === 'number') return Math.abs(actual - expected) <= near ? [] : [`${at}：${actual}，旧版 ${expected}`]
  if (typeof actual === 'string' && typeof expected === 'string') return written(actual) === written(expected) ? [] : [`${at}：${actual}，旧版 ${expected}`]
  if (!actual || !expected || typeof actual !== 'object' || Array.isArray(actual) !== Array.isArray(expected)) {
    return [`${at}：${JSON.stringify(actual)}，旧版 ${JSON.stringify(expected)}`]
  }
  const keys = [...new Set([...Object.keys(actual), ...Object.keys(expected)])]
  return keys.flatMap(key => unlike(actual[key], expected[key], `${at}/${key}`))
}
// The cloud's Linux readings were taken in Electron, where Chinese words drew much narrower (the
// notice 216 wide); WebKit there, with the Chinese fonts Playwright installs for it, draws them as
// wide as the Mac does (306). There a box ([left, top, width, height]) is held to them only by how
// far down it is and how high, which do not follow the words' width; on the Mac by all four.
export const widths = process.platform === 'darwin'
export const upright = value => {
  if (Array.isArray(value) && value.length === 4 && value.every(Number.isFinite)) return widths ? value : [value[1], value[3]]
  if (Array.isArray(value)) return value.map(upright)
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, part]) => [key, upright(part)]))
  return value
}
