// `atOnce` tasks run together and the rest wait their turn, first come first served (#854). One that has
// waited `wait` ms, or that comes when `most` are waiting already, fails with the error `refuse` makes.
export function createWaitingLine({ atOnce, wait, most, refuse }) {
  const line = []
  let running = 0
  const turn = () => new Promise((resolve, reject) => {
    if (line.length >= most) { reject(refuse()); return }
    const start = () => { clearTimeout(timer); resolve() }
    const timer = setTimeout(() => { line.splice(line.indexOf(start), 1); reject(refuse()) }, wait)
    line.push(start)
  })
  return async task => {
    // Whoever ends hands its place to the next in line, so `running` changes only when none waits.
    if (running < atOnce) running++
    else await turn()
    try { return await task() } finally {
      const next = line.shift()
      if (next) next()
      else running--
    }
  }
}
