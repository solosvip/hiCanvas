// The new editor's toolbar against the old one's (#438): the product page on a blank board in
// both themes, through the steps the readings were taken with, every reading equal to the old
// one except the names written anew on purpose (feature list, intentional differences).
import { app, nativeTheme } from 'electron'
import { installCaptureRetry } from './capture-retry.mjs'
import { readFile, writeFile } from 'node:fs/promises'
import { isDeepStrictEqual } from 'node:util'
import { openDriver } from '../ui-preview/driver.mjs'
import { readToolbar } from '../ui-preview/toolbar-scenario.mjs'

installCaptureRetry(app)

const manifest = JSON.parse(await readFile(process.argv.at(-1), 'utf8'))
app.setPath('userData', manifest.profile)
app.setPath('sessionData', manifest.profile)

// The old names that hiCanvas writes anew, after the feature list's words (#434, #438).
const renamed = { '便笺 — N': '便签 — N' }
const rename = value => typeof value === 'string' ? renamed[value] ?? value
  : Array.isArray(value) ? value.map(rename)
  : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, rename(v)])) : value

// Stops the old interface has on the way from the board that the new one has not yet (#490): the
// board's settings, switch and image results (#446), all but the settings without a test id. The
// first, its button to skip to the board's content (I01), the new one has too (#498). They have no
// hint, so the stops after them are read alike.
const notYet = (stop, at) => stop === 'hicanvas.settings-button' || (stop === 'button' && at > 0)
const later = reading => reading.keyWalk ? { ...reading, keyWalk: reading.keyWalk.filter(([stop], at) => !notYet(stop, at)) } : reading

function differences(actual, expected, path = '') {
  if (isDeepStrictEqual(actual, expected)) return []
  if (actual && expected && typeof actual === 'object' && typeof expected === 'object') {
    return [...new Set([...Object.keys(actual), ...Object.keys(expected)])].flatMap(key => differences(actual[key], expected[key], `${path}/${key}`))
  }
  return [{ path, actual, expected }]
}

app.on('window-all-closed', () => {})
app.whenReady().then(async () => {
  const result = { themes: {}, refused: [] }
  try {
    const { readings } = JSON.parse(await readFile(new URL('../ui-preview/toolbar-readings.json', import.meta.url), 'utf8'))
    // The board follows the system's look until ⌘/ turns it dark, as the old one was read.
    nativeTheme.themeSource = 'light'
    for (const theme of ['light', 'dark']) {
      const driver = await openDriver({ url: `${manifest.base}/?conversation=${manifest.boards[theme]}&editor=new`, base: manifest.base,
        ready: `!!document.querySelector('[data-testid="toolbar.handle"]')`, partition: `toolbar-${process.pid}-${theme}` })
      const actual = await readToolbar(driver, { theme })
      result.refused.push(...driver.refused); driver.close()
      result.themes[theme] = { differences: differences(actual, later(rename(readings[theme]))), actual }
    }
    result.ok = !result.refused.length && Object.values(result.themes).every(theme => !theme.differences.length)
  } catch (error) { result.error = String(error?.stack || error) }
  await writeFile(manifest.result, JSON.stringify(result, null, 2))
  app.exit(result.ok ? 0 : 1)
})
