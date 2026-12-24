import { setTimeout as delay } from 'node:timers/promises'

// Waits until the preview page says its board is drawn, asking it only that: getState reads the whole board, 1.4 s
// a time on one of five thousand, and a wait asks over and over (#918). evaluate runs code in the page.
export async function untilDrawn(evaluate, timeout = 20000) {
  for (const end = Date.now() + timeout; ;) {
    const value = await evaluate('globalThis.__HICANVAS_RENDERER_PREVIEW__?.readiness()')
    const error = value?.error || value?.lastError?.message
    if (error) throw new Error(error)
    if (value?.ready) return
    if (Date.now() > end) throw new Error('等待预览画好超时。')
    await delay(20)
  }
}
