// One part of the new editor's interface against the old one's readings (readings-parts.mjs): the
// product page on a board of three shapes in both themes, through the steps the readings were
// taken with, every reading equal to the old one except what the part leaves out on purpose.
import { app, nativeTheme } from 'electron'
import { installCaptureRetry } from './capture-retry.mjs'
import { readFile, writeFile } from 'node:fs/promises'
import { isDeepStrictEqual } from 'node:util'
import { openDriver } from '../ui-preview/driver.mjs'
import { readingParts } from '../ui-preview/readings-parts.mjs'

installCaptureRetry(app)

const manifest = JSON.parse(await readFile(process.argv.at(-1), 'utf8'))
const part = readingParts[manifest.part]
app.setPath('userData', manifest.profile)
app.setPath('sessionData', manifest.profile)

const adjusted = (reading, old, theme) => { const copy = structuredClone(reading); part.adjust?.(copy, old, theme); return copy }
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
    const { readings } = JSON.parse(await readFile(new URL(`../ui-preview/${part.readings}`, import.meta.url), 'utf8'))
    // The board follows the system's look until ⌘/ turns it dark, as the old one was read.
    nativeTheme.themeSource = 'light'
    for (const theme of ['light', 'dark']) {
      // In 简体中文 whatever the computer's language (#548), as the old one was read.
      const driver = await openDriver({ url: `${manifest.base}/?conversation=${manifest.boards[theme]}&editor=new&lang=zh-cn`, base: manifest.base,
        ready: `!!document.querySelector(${JSON.stringify(part.ready)})`, partition: `${manifest.part}-${process.pid}-${theme}`,
        // Pages hiCanvas made are shown from the content host: let through where the board has them.
        pages: Boolean(part.pages || part.content), desktop: Boolean(part.desktop) })
      const actual = await part.read(driver, { theme })
      // Turned away as they always are; a part that makes an outside service's embed names the pages it
      // expects to be turned away (`refuses`, each a page or a pattern), and only those are not counted against it.
      const expected = url => part.refuses?.some(page => page instanceof RegExp ? page.test(url) : page === url)
      result.refused.push(...driver.refused.filter(url => !expected(url)))
      driver.close()
      result.themes[theme] = { differences: differences(adjusted(actual, false, theme), adjusted(readings[theme], true, theme)), actual }
    }
    result.ok = !result.refused.length && Object.values(result.themes).every(theme => !theme.differences.length)
  } catch (error) { result.error = String(error?.stack || error) }
  await writeFile(manifest.result, JSON.stringify(result, null, 2))
  app.exit(result.ok ? 0 : 1)
})
