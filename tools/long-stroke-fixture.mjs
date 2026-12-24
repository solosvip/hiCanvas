// A long line drawn by moving the pointer along a wandering path, for the long stroke tests (#837).
import { drawFixture } from './draw-fixture.mjs'

export const at = n => [400 + 300 * Math.sin(n / 40), 300 + 200 * Math.sin(n / 23)]

// Draws `moves` moves with `tool`, then hands the board and the time each move took to `run`.
export async function drawn(tool, moves, run, extra = {}) {
  const f = await drawFixture()
  try {
    f.interaction.setTool(tool)
    f.pointer('down', ...at(0), extra)
    const times = []
    for (let n = 1; n <= moves; n++) {
      const from = performance.now()
      f.pointer('move', ...at(n))
      times.push(performance.now() - from)
    }
    await f.pointer('up', ...at(moves), extra)
    await run(f, times)
  } finally { f.close() }
}
