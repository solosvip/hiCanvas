import { setTimeout as delay } from 'node:timers/promises'

// What the embeds check's three walks share for WebKit (#622, #717).

// The window's page at a new size. The driver's queue does not wait for Playwright's resize, so the next
// step could run at the old size: wait until the page says the new one and has drawn it.
export async function resizePage(window, width, height) {
  const evaluate = code => window.webContents.executeJavaScript(code), end = Date.now() + 5000
  window.setContentSize(width, height)
  while (!await evaluate(`innerWidth===${width}&&innerHeight===${height}`)) {
    if (Date.now() > end) throw new Error(`页面没改成 ${width}×${height}`)
    await delay(20)
  }
  await evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
}

// WebKit on a Mac tabs past buttons: the shell lets Tab on them (tabFocusesLinks, #688), which Playwright's
// WebKit cannot be told, and Option-Tab is that Tab. WebKit elsewhere (the cloud's Linux) tabs to them.
export const tabModifiers = process.platform === 'darwin' ? ['alt'] : []
