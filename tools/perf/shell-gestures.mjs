// What tools/perf-shell.mjs measures in the Swift shell (#621): its options, and the inputs of each
// gesture as the shell's control port takes them (tools/shell-control.mjs), sent at inputRate, twice
// the frame clock perf-baseline holds to (#188), so a frame without new input is the drawing's fault.
import { inputRate } from './config.mjs'

export const shellPhases = ['pan', 'zoom', 'drag']
export const shellUsage = 'node tools/perf-shell.mjs --port 43329 [--sizes 500,2000,5000] [--runs 3] [--duration-ms 2500] [--load-note 说明]'

export function parseShellPerfOptions(argv) {
  const options = { sizes: [500, 2000, 5000], runs: 3, durationMs: 2500, port: null, loadNote: '' }
  const takes = {
    '--sizes': value => { options.sizes = value.split(',').map(Number) },
    '--runs': value => { options.runs = Number(value) },
    '--duration-ms': value => { options.durationMs = Number(value) },
    '--port': value => { options.port = Number(value) },
    '--load-note': value => { options.loadNote = value },
  }
  for (let i = 0; i < argv.length; i += 2) {
    const take = takes[argv[i]]
    if (!take || argv[i + 1] === undefined) throw new Error(`用法：${shellUsage}`)
    take(argv[i + 1])
  }
  const { port, sizes, runs, durationMs } = options
  // The person's own services are on 43218 (npm start) and 43219 (the installed app).
  if (!Number.isInteger(port) || port < 43300 || port > 65535) {
    throw new Error(`先在占用白板登记端口，再用 --port 给 43300–65535 里的一个。\n用法：${shellUsage}`)
  }
  const sized = size => Number.isInteger(size) && size > 0 && size <= 20000
  if (!sizes.length || !sizes.every(sized)) throw new Error('--sizes 是 1–20000 的整数，逗号隔开。')
  if (!Number.isInteger(runs) || runs < 1 || runs > 10) throw new Error('--runs 是 1–10 的整数。')
  if (!Number.isInteger(durationMs) || durationMs < 500 || durationMs > 20000) throw new Error('--duration-ms 是 500–20000 的整数。')
  return options
}

// The control port's requests for `name` around `at` (a point of the page): the view panned by the wheel,
// zoomed by Control and the wheel, or a shape pressed at `at` and dragged along a 100 by 70 diagonal.
// Each turns back every quarter second, so the board stays in view however long it goes. A drag's
// release is apart (`release`), sent once its frames are counted, as perf-baseline stops its clocks.
export function gesturePlan(name, at, durationMs) {
  if (!shellPhases.includes(name)) throw new Error(`不认识的手势：${name}`)
  const count = Math.round(durationMs * inputRate / 1000), turn = inputRate / 4, steps = []
  for (let i = 0; i < count; i++) {
    const way = Math.floor(i / turn) % 2 ? -1 : 1
    if (name === 'pan') steps.push({ method: 'wheel', params: { ...at, deltaX: 0, deltaY: 6 * way, modifiers: [] } })
    if (name === 'zoom') steps.push({ method: 'wheel', params: { ...at, deltaX: 0, deltaY: 4 * way, modifiers: ['control'] } })
    if (name === 'drag') {
      const phase = (i % (2 * turn)) / turn, along = phase <= 1 ? phase : 2 - phase
      const point = { x: Math.round(at.x + 100 * along), y: Math.round(at.y + 70 * along) }
      steps.push({ method: 'mouse', params: { ...point, type: i ? 'drag' : 'down', modifiers: [] } })
    }
  }
  const last = steps.at(-1).params
  const release = name === 'drag' ? { method: 'mouse', params: { x: last.x, y: last.y, type: 'up', modifiers: [] } } : null
  return { steps, release }
}
