// Chromium now and then fails a screenshot with UnknownVizError when the machine is busy
// (#331): no frame was ready to copy. Every Electron entry of the native checks installs
// this as it starts (tools/capture-retry.test.mjs holds them to it): each screenshot that
// fails so is taken again after a fresh paint, at most twice, and every retry is printed
// (NATIVE-RETRY), so that it cannot hide a page that never paints. Any other failure, or a
// third one, stands.
import { setTimeout as delay } from 'node:timers/promises'

export async function retryCapture(capture, repaint, { tries = 3, wait = 100, log = line => console.log(line) } = {}) {
  for (let attempt = 1; ; attempt++) {
    try { return await capture() } catch (error) {
      if (attempt >= tries || !/UnknownVizError/.test(String(error?.message ?? error))) throw error
      log(`NATIVE-RETRY 截图遇到 UnknownVizError，重画后再截（第 ${attempt} 次）`)
      repaint(); await delay(wait)
    }
  }
}

const installed = Symbol.for('hicanvas.captureRetry')
export function installCaptureRetry(app) {
  if (app[installed]) return
  app[installed] = true
  app.on('web-contents-created', (_event, contents) => {
    const capture = contents.capturePage.bind(contents)
    contents.capturePage = (...args) => retryCapture(() => capture(...args), () => { if (!contents.isDestroyed()) contents.invalidate() })
  })
}
