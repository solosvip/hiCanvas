// The window of tools/renderer-preview/recorder-check.mjs (#370): it opens the first page
// and closes once the second has run its script.
import { app, BrowserWindow } from 'electron'
import { installCaptureRetry } from './capture-retry.mjs'
installCaptureRetry(app)

const [url, profile] = process.argv.slice(-2)
app.setName('hiCanvas recorder check')
app.setPath('userData', profile)
app.setPath('sessionData', profile)
if (process.platform === 'darwin') app.setActivationPolicy('prohibited')
// Not awaited here: the app is ready only once this file has run.
app.whenReady().then(() => {
  const window = new BrowserWindow({ show: false })
  window.webContents.on('page-title-updated', (event, title) => { if (title === 'ran') app.exit(0) })
  window.loadURL(url).catch(() => {})
})
