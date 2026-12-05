// The interface's parts against the old interface's (#437): the preview page in both themes,
// through the same steps the readings were taken with, every reading equal to the old one.
import { app } from 'electron'
import { installCaptureRetry } from './capture-retry.mjs'
import { readFile, writeFile } from 'node:fs/promises'
import { isDeepStrictEqual } from 'node:util'
import { openDriver } from '../ui-preview/driver.mjs'
import { readParts } from '../ui-preview/scenario.mjs'

installCaptureRetry(app)

const manifest = JSON.parse(await readFile(process.argv.at(-1), 'utf8'))
app.setPath('userData', manifest.profile)
app.setPath('sessionData', manifest.profile)

// Where two readings differ, the paths that differ, each with both values.
function differences(actual, expected, path = '') {
  if (isDeepStrictEqual(actual, expected)) return []
  if (actual && expected && typeof actual === 'object' && typeof expected === 'object') {
    return [...new Set([...Object.keys(actual), ...Object.keys(expected)])].flatMap(key => differences(actual[key], expected[key], `${path}/${key}`))
  }
  return [{ path, actual, expected }]
}

// Each theme has a window of its own; closing the first must not end the app.
app.on('window-all-closed', () => {})
app.whenReady().then(async () => {
  const result = { themes: {}, refused: [] }
  try {
    const { readings } = JSON.parse(await readFile(new URL('../ui-preview/legacy-readings.json', import.meta.url), 'utf8'))
    for (const theme of ['light', 'dark']) {
      const driver = await openDriver({ url: `${manifest.url}/tools/ui-preview/index.html?theme=${theme}`, base: manifest.url,
        ready: 'window.__uiPreviewReady === true', partition: `ui-kit-${process.pid}-${theme}` })
      const actual = await readParts(driver, {
        async openDialog(d) { const b = JSON.parse(await d.run(`JSON.stringify((() => { const r = document.querySelector('[data-testid="preview.shortcuts"]')
          .getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })())`)); await d.click(...b) },
      })
      result.refused.push(...driver.refused); driver.close()
      result.themes[theme] = { differences: differences(actual, readings[theme]), actual }
    }
    result.ok = !result.refused.length && Object.values(result.themes).every(theme => !theme.differences.length)
  } catch (error) { result.error = String(error?.stack || error) }
  await writeFile(manifest.result, JSON.stringify(result, null, 2))
  app.exit(result.ok ? 0 : 1)
})
