// The first thing drawn on the outline canvas after the app opens made everything stand still for about a second
// (#845; in the Swift shell on a cloud Mac, 698 to 1514 ms): the engine brings up the page's graphics process and
// then a layer of its own for the canvas, and the page waits for both. So both are done ahead, where nobody waits:
// a worker brings up the process, and once the board is drawn and the page at rest, a clear stroke brings up the
// layer; then it was 77 ms at most. Neither helps alone, and a stroke before the page is at rest comes to nothing.
// Where a worker cannot be had, nothing is done, and the first selection is as slow as it was.

// At rest: the frames of this long came without a stop between two of them. The page's own first drawing stops
// for up to a second, 100 to 150 ms after the board is there.
const REST = 500, STOP = 100

const startWorker = () => new Worker(new URL('./graphics-worker.js', import.meta.url), { type: 'module' })

export function createWarmUp(start = startWorker) {
  let process = null, done = false
  // Whether the graphics process is up. Asked once, and never fails.
  const processUp = () => (process ??= new Promise(answer => {
    const worker = start()
    worker.onmessage = ({ data }) => { worker.terminate(); answer(data === true) }
    // Said to be dealt with, or the page would report it as an error of its own.
    worker.onerror = event => { event.preventDefault(); worker.terminate(); answer(false) }
  }).catch(() => false))

  // `stroke` draws on the canvas of the board just mounted. Once for the page: another board, another language
  // or a new mount finds everything up. A board gone before its turn leaves it to the next. Returns how to stop.
  return function warmUp(window, stroke) {
    let frame = null, stopped = done
    if (!done) processUp().then(up => {
      let since = null, last = null
      const tick = () => {
        if (stopped || done) return
        const now = window.performance.now()
        if (last === null || now - last > STOP) since = now
        last = now
        if (now - since < REST) { frame = window.requestAnimationFrame(tick); return }
        done = true
        stroke()
      }
      if (up) tick()
    })
    return () => { stopped = true; window.cancelAnimationFrame(frame) }
  }
}

export const warmUpOutlines = createWarmUp()
