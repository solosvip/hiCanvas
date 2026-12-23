import { renderError } from './words.js'

// Loading what the content host shows, a few at a time (#854). A browser opens six connections to one address,
// so a board's pictures and saves would wait behind its web pages if those were all asked for at once.
const AT_ONCE = 3
// How long to wait before asking again, by why it did not come (`error.again`), a little longer each time.
const PAUSES = Object.freeze({
  busy: Object.freeze([1000, 2000, 5000]),
  away: Object.freeze([1000, 2000, 5000, 10000]),
  full: Object.freeze([10000, 20000, 30000]),
})

// The service does not answer: it may just be starting again.
export const serviceAway = cause => renderError('content.away', [], { again: 'away', cause })

export function createContentTurns({ atOnce = AT_ONCE, pauses = PAUSES } = {}) {
  const line = [], waiting = new Set()
  let running = 0
  function next() { while (running < atOnce && line.length) { running++; line.shift()() } }
  const turn = signal => new Promise((resolve, reject) => {
    const leave = () => { line.splice(line.indexOf(start), 1); reject(signal.reason) }
    const start = () => { signal?.removeEventListener('abort', leave); resolve() }
    signal?.addEventListener('abort', leave, { once: true })
    line.push(start)
    next()
  })
  const pause = (again, tries, signal) => new Promise((resolve, reject) => {
    const end = settle => { clearTimeout(timer); signal?.removeEventListener('abort', leave); waiting.delete(wake); settle() }
    const leave = () => end(() => reject(signal.reason)), wake = () => end(resolve)
    const timer = setTimeout(wake, pauses[again][Math.min(tries, pauses[again].length - 1)])
    signal?.addEventListener('abort', leave, { once: true })
    if (again === 'full') waiting.add(wake)
  })
  return {
    // Runs `task` when its turn comes. While it fails in a way that passes (`error.again`: the host is busy, full
    // or away) it is run again after a pause; `onWaiting(error)` is told why each time but for a busy host. Given
    // up as soon as `signal` is aborted: a frame deleted while it waited is never asked for.
    async take(task, { signal, onWaiting } = {}) {
      for (let tries = 0; ; tries++) {
        signal?.throwIfAborted()
        await turn(signal)
        let failure
        try { return await task() } catch (error) { failure = error } finally { running--; next() }
        if (signal?.aborted || !pauses[failure?.again]) throw failure
        if (failure.again !== 'busy') onWaiting?.(failure)
        await pause(failure.again, tries, signal)
      }
    },
    // Something of this page's was let go of: those the host had no room for ask again now.
    freed() { for (const wake of [...waiting]) wake() },
  }
}

export const contentTurns = createContentTurns()
