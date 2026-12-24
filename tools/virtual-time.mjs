// For a test whose waits are all on timers of this process, with nothing read from a disk or a network between them:
// runs `work` with setTimeout, setInterval, Date and performance.now on a clock of the test's own, moved on as soon as
// what waits on it has had its turn. A wait of seconds then takes none, and what comes before what stays as it was (#918).
export async function withoutWaiting(t, work, step = 5) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: Date.now() })
  const clock = t.mock.method(performance, 'now', () => Date.now())
  let done = false
  const result = Promise.resolve().then(work).finally(() => { done = true })
  result.catch(() => {})
  try {
    while (!done) {
      await new Promise(setImmediate)
      t.mock.timers.tick(step)
    }
    return await result
  } finally {
    clock.mock.restore()
    t.mock.timers.reset()
  }
}
