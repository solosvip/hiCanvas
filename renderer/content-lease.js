import { contentTurns } from './content-turns.js'

// What this page has at the content host (#854). It says once a minute, for all its frames in one request, that
// they are still shown, so that a full host can take back the places of pages that closed without a word; and as
// the page goes, that they are not. A frame the host no longer has (the service was started again, or this page
// could not speak for long) is told so: what it shows still works, and its owner loads it again when it suits.
const REPORT_EVERY = 60000

// `request(method, body, last)` asks the host; `last` marks a request that must outlive the page.
export function createContentLease(request) {
  const shown = new Map()
  let timer = null, reporting = false
  const told = instances => ({ instances: Object.fromEntries(instances.map(({ id, revokeToken }) => [id, revokeToken])) })
  async function report() {
    if (reporting) return
    reporting = true
    try {
      const { gone } = await request('PUT', told([...shown.values()]))
      for (const id of gone) {
        const lost = shown.get(id)
        shown.delete(id)
        lost?.onGone()
      }
    } catch { /* The service is away: that says nothing about the frames, and the next report asks again. */ }
    finally { reporting = false; rest() }
  }
  const leave = () => { void request('DELETE', told([...shown.values()]), true).catch(() => {}) }
  function rest() {
    if (timer === null || shown.size) return
    clearInterval(timer)
    timer = null
    globalThis.removeEventListener?.('pagehide', leave)
  }
  return {
    keep(instance, onGone) {
      shown.set(instance.id, { ...instance, onGone })
      if (timer !== null) return
      timer = setInterval(report, Math.min(REPORT_EVERY, instance.leaseMs / 2))
      globalThis.addEventListener?.('pagehide', leave)
    },
    // `gone`: the host was the one to say it does not have it.
    async release(instance, gone) {
      shown.delete(instance.id)
      rest()
      if (!gone) await request('DELETE', told([instance]), true).catch(() => {})
      contentTurns.freed()
    },
  }
}
