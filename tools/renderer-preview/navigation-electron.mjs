// The new editor's navigation against the old one's (#442): the product page on a board of three
// shapes in both themes, through the steps the readings were taken with, every reading equal to
// the old one except where the words are written anew on purpose: the zoom menu's rows take the
// feature list's names, so the menu's width and its rows' are left out of the comparison.
import { app, nativeTheme } from 'electron'
import { installCaptureRetry } from './capture-retry.mjs'
import { readFile, writeFile } from 'node:fs/promises'
import { isDeepStrictEqual } from 'node:util'
import { openDriver } from '../ui-preview/driver.mjs'
import { readNavigation } from '../ui-preview/navigation-scenario.mjs'

installCaptureRetry(app)

const manifest = JSON.parse(await readFile(process.argv.at(-1), 'utf8'))
app.setPath('userData', manifest.profile)
app.setPath('sessionData', manifest.profile)

const ownWords = '（按自己的字，宽度不比）'
function withoutMenuWidths(reading) {
  const copy = structuredClone(reading), menu = copy.menu?.menu
  if (menu) {
    menu.box[2] = ownWords
    for (const row of menu.rows) row[3] = ownWords
  }
  return copy
}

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
    const { readings } = JSON.parse(await readFile(new URL('../ui-preview/navigation-readings.json', import.meta.url), 'utf8'))
    // The board follows the system's look until ⌘/ turns it dark, as the old one was read.
    nativeTheme.themeSource = 'light'
    for (const theme of ['light', 'dark']) {
      const driver = await openDriver({ url: `${manifest.base}/?conversation=${manifest.boards[theme]}&editor=new`, base: manifest.base,
        ready: `!!document.querySelector('[data-testid="minimap.zoom-menu-button"]')`, partition: `navigation-${process.pid}-${theme}` })
      const actual = await readNavigation(driver, { theme })
      result.refused.push(...driver.refused); driver.close()
      result.themes[theme] = { differences: differences(withoutMenuWidths(actual), withoutMenuWidths(readings[theme])), actual }
    }
    result.ok = !result.refused.length && Object.values(result.themes).every(theme => !theme.differences.length)
  } catch (error) { result.error = String(error?.stack || error) }
  await writeFile(manifest.result, JSON.stringify(result, null, 2))
  app.exit(result.ok ? 0 : 1)
})
