// What stands in for the service's trouble in ./shell-saving-steps.mjs: a plugin of the board's server and its two
// switches. `slow`: each board save held this long, and dropped when what sent it has gone meanwhile; a shell that
// quits or closes the window without waiting for the save loses it. `refused`: every board save answered 500, as the
// local service answers a disk it cannot write; the page keeps the work on screen as unsaved (ADR 0018).
const SLOW_MS = 1500
export const REASON = '合成：这一次存不进去'

export function awkwardSaves() {
  const saves = { slow: false, refused: false }
  const inTheWay = (request, response, next) => {
    if (request.method !== 'POST' || !request.url.startsWith('/api/canvas/operations')) return next()
    if (saves.refused) return response.writeHead(500, { 'content-type': 'application/json' }).end(JSON.stringify({ error: REASON }))
    if (!saves.slow) return next()
    let gone = false
    response.once('close', () => { gone = true })
    setTimeout(() => gone ? request.socket.destroy() : next(), SLOW_MS)
  }
  saves.plugin = { name: 'shell-check-awkward-saves', enforce: 'pre', configureServer: server => { server.middlewares.use(inTheWay) } }
  return saves
}
