// The interface's walks (tools/ui-preview/walks.mjs, the manifest's `walk`) in offscreen Electron
// windows (tools/ui-preview/driver.mjs), each page in a partition of its own; ui-walk-webkit.mjs is
// the same in WebKit (#622).
import { app, nativeTheme } from 'electron'
import { readFile, writeFile } from 'node:fs/promises'
import { installCaptureRetry } from './capture-retry.mjs'
import { openDriver } from '../ui-preview/driver.mjs'
import { walks } from '../ui-preview/walks.mjs'

installCaptureRetry(app)
const manifest = JSON.parse(await readFile(process.argv.at(-1), 'utf8'))
app.setPath('userData', manifest.profile)
app.setPath('sessionData', manifest.profile)

// Each page has a window of its own; closing one must not end the app.
app.on('window-all-closed', () => {})
app.whenReady().then(async () => {
  // The board follows the system's look until ⌘/ turns it dark, as the old one was read.
  nativeTheme.themeSource = 'light'
  const result = await walks[manifest.walk](manifest, ({ key, ...options }) => openDriver({ ...options, partition: `${key}-${process.pid}` }))
  await writeFile(manifest.result, JSON.stringify(result, null, 2))
  app.exit(result.ok ? 0 : 1)
})
