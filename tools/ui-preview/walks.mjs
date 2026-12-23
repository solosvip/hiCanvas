// The interface's parts against the old interface's readings (#437, #438, readings-parts.mjs), in
// WebKit (#716): each walk opens a page per theme and stage (stages.mjs) with `open` (webkit-driver.mjs's openWebKitDriver),
// walks the steps the readings were taken with, and gives what it read, what differs from the old
// readings and the requests turned away. `open` is given the page's address and options, and a
// `key` that names the page.
import { EMBED_RELAY_HOST, embedRelayPlayer } from '../../content-channel/index.js'
import { readFile } from 'node:fs/promises'
import { isDeepStrictEqual } from 'node:util'
import { readParts } from './scenario.mjs'
import { readToolbar } from './toolbar-scenario.mjs'
import { readingParts } from './readings-parts.mjs'
import { englishParts, englishTheme } from './english-parts.mjs'
import { putModels } from './english-models.mjs'
import { englishWalk } from './english-walk.mjs'
import { clockScript, onPageClock } from './page-clock.mjs'
import { given, pieceName, piecesOf, stagesOf } from './stages.mjs'
import { against, fromMac, listed, written } from './webkit-differences.mjs'

// Every page keeps a clock that runs ahead while nothing is under way in it (page-clock.mjs).
const byClock = { init: clockScript, pace: onPageClock }
const legacy = async file => JSON.parse(await readFile(new URL(file, import.meta.url), 'utf8')).readings

// Where two readings differ, the paths that differ, each with both values.
export function differences(actual, expected, path = '') {
  if (isDeepStrictEqual(actual, expected)) return []
  if (actual && expected && typeof actual === 'object' && typeof expected === 'object') {
    return [...new Set([...Object.keys(actual), ...Object.keys(expected)])].flatMap(key => differences(actual[key], expected[key], `${path}/${key}`))
  }
  return [{ path, actual, expected }]
}

// A reading with the interface's Chinese face taken out of its font lists: it leads every list
// (src/styles/fonts.css, #708), and the old app, whose readings these are, had none.
export function withoutFace(reading) {
  if (typeof reading === 'string') return reading.replaceAll('"hiCanvas CJK", ', '').replaceAll('hiCanvas CJK, ', '')
  if (Array.isArray(reading)) return reading.map(withoutFace)
  if (!reading || typeof reading !== 'object') return reading
  return Object.fromEntries(Object.entries(reading).map(([key, value]) => [key, withoutFace(value)]))
}

// Each piece (a theme, or a stage of the steps in one; stages.mjs) in a page of its own, closed before the next; the
// result as the checks write it, by theme: what differs from the old readings (`found`) and what of that the lists for
// `check` do not account for (`differences`, webkit-differences.mjs): the Mac's, and on Linux its own after it.
async function walk(check, pieces, open, read, { refuses = () => false, linux = process.platform === 'linux' } = {}) {
  const result = { themes: {}, refused: [] }
  try {
    const groups = await listed(check), onLinux = linux && await listed(check, 'linux')
    for (const { theme, stage } of pieces) {
      const gives = stage && stagesOf(check)[stage].gives, old = given(await oldOf(check, theme), gives)
      const driver = await open({ theme, stage })
      try {
        const actual = await read(driver, { theme, stage })
        result.refused.push(...driver.refused.filter(url => !refuses(url)))
        const found = differences(readingOf(check, actual, theme), old), left = against(found, groups, theme, gives)
        const taken = result.themes[theme] ??= { differences: [], found: [], actual: {} }
        taken.differences.push(...onLinux ? against(fromMac(left), onLinux, theme, gives) : left)
        taken.found.push(...found)
        Object.assign(taken.actual, actual)
      } finally { await driver.close() }
    }
    result.ok = !result.refused.length && Object.values(result.themes).every(theme => !theme.differences.length)
  } catch (error) { result.error = String(error?.stack || error) }
  return result
}

// The old reading `actual` is held to, and `actual` as it is compared with it: the old names written
// anew (the toolbar), and what a part leaves out on purpose taken from both (readings-parts.mjs).
export async function oldOf(check, theme) {
  if (check === 'ui-kit') return (await legacy('./legacy-readings.json'))[theme]
  if (check === 'toolbar') return rename((await legacy('./toolbar-readings.json'))[theme])
  const part = readingParts[check], old = structuredClone((await legacy(`./${part.readings}`))[theme])
  part.adjust?.(old, true, theme)
  return old
}
export function readingOf(check, actual, theme) {
  const copy = structuredClone(written(withoutFace(actual)))
  readingParts[check]?.adjust?.(copy, false, theme)
  return copy
}

// The parts (ui/kit) on their preview page (#437).
export async function walkUiKit(manifest, open) {
  return walk('ui-kit', piecesOf('ui-kit'), ({ theme }) => open({ url: `${manifest.url}/tools/ui-preview/index.html?theme=${theme}`, base: manifest.url,
    ready: 'window.__uiPreviewReady === true', key: `ui-kit-${theme}`, asRecorded: true, ...byClock }), driver => readParts(driver, {
    async openDialog(d) {
      const b = JSON.parse(await d.run(`JSON.stringify((() => { const r = document.querySelector('[data-testid="preview.shortcuts"]')
        .getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })())`))
      await d.click(...b)
    },
  }))
}

// The old names that hiCanvas writes anew, after the feature list's words (#434, #438).
const renamed = { '便笺 — N': '便签 — N' }
const rename = value => typeof value === 'string' ? renamed[value] ?? value
  : Array.isArray(value) ? value.map(rename)
  : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, rename(v)])) : value

// The bottom toolbar on a blank board in each theme (#438). The stops on the way from the board are
// the same in both now: the button to skip to the board's content (I01, #498) and the board's
// settings, switch and image results (#446). In 简体中文 whatever the computer's language (#548).
export async function walkToolbar(manifest, open) {
  return walk('toolbar', manifest.pieces, piece => open({ url: `${manifest.base}/?conversation=${manifest.boards[pieceName(piece)]}&lang=zh-cn`,
    base: manifest.base, ready: `!!document.querySelector('[data-testid="toolbar.handle"]')`, key: `toolbar-${pieceName(piece)}`, asRecorded: true,
    ...byClock }), readToolbar)
}

// Whether a turned-away address is one the part names in `refuses` (each a page or a pattern). hiCanvas's
// own page that frames a player (#781) is turned away here in that player's place, so it counts as it.
export function turnedAway(part, url) {
  const { protocol, hostname, pathname, search } = new URL(url)
  const meant = protocol === 'http:' && hostname === EMBED_RELAY_HOST && embedRelayPlayer(pathname + search) || url
  return part.refuses?.some(page => page instanceof RegExp ? page.test(meant) : page === meant) ?? false
}

// One part of the new editor's interface (manifest.part) on a board of three shapes in each theme,
// every reading equal to the old one except what the part leaves out on purpose. Pages hiCanvas made
// are shown from the content host: let through where the board has them. A part that makes an
// outside service's embed names the pages it expects to be turned away (`refuses`, each a page or a
// pattern), and only those are not counted against it.
export async function walkReadings(manifest, open) {
  const part = readingParts[manifest.part]
  return walk(manifest.part, manifest.pieces, piece => open({ url: `${manifest.base}/?conversation=${manifest.boards[pieceName(piece)]}&lang=zh-cn`,
    base: manifest.base, ready: `!!document.querySelector(${JSON.stringify(part.ready)})`, key: `${manifest.part}-${pieceName(piece)}`,
    pages: Boolean(part.pages || part.content), asRecorded: true, ...byClock }), part.read, { refuses: url => turnedAway(part, url) })
}

// The interface in English with nothing cut off or sticking out (#539): each part of the share
// (manifest.boards) walked in English on its own board (english-walk.mjs) in its theme, a narrow
// window at its width; every part read for words a person could not read in full, the scanner first
// shown words it must find.
export async function walkEnglish(manifest, open) {
  const result = { parts: {} }
  for (const [id, board] of Object.entries(manifest.boards)) {
    const part = englishParts[id], theme = englishTheme(id), started = performance.now()
    try {
      await putModels(manifest.settings, manifest.models[id])
      const driver = await open({ url: `${manifest.base}/?conversation=${board}&lang=en`, base: manifest.base,
        ready: `!!document.querySelector(${JSON.stringify(part.ready)})`, ...part.width && { width: part.width, height: 800 },
        key: `english-${id}`, pages: Boolean(part.pages || part.content), ...byClock })
      try {
        const walked = englishWalk(driver, { name: id, shots: manifest.shots })
        await walked.probe()
        await (part.walk ? part.walk(walked, driver, { theme }) : part.read(walked.driver, { theme, stage: part.stage }))
        // Turned away as they always are; a part that makes an outside service's embed names those.
        const refused = driver.refused.filter(url => !turnedAway(part, url))
        result.parts[id] = { ...walked.result(), refused, seconds: Math.round((performance.now() - started) / 1000), theme }
      } finally { await driver.close() }
    } catch (error) { result.parts[id] = { error: String(error?.stack || error), theme } }
  }
  result.ok = Object.values(result.parts).every(walk => !walk.error && !walk.findings.some(f => f.kind !== 'pending') && !walk.refused.length)
  return result
}

export const walks = { 'ui-kit': walkUiKit, toolbar: walkToolbar, readings: walkReadings, english: walkEnglish }
