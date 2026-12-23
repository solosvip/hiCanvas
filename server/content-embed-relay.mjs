import {embedRelayPlayer} from '../content-channel/index.js'

// The page that frames a player for the board (content-channel/embed-relay.js, #781): the same for every
// board, with no script, no board data and nothing to reach. Only the pages of this computer may frame it.
const policy = "default-src 'none'; style-src 'unsafe-inline'; frame-src https:; base-uri 'none'; form-action 'none'; "
  + 'frame-ancestors http://127.0.0.1:* http://localhost:*'
const attribute = value => value.replace(/[&"<>]/g, character => `&#${character.charCodeAt(0)};`)
const page = player => `<!doctype html><meta charset="utf-8"><title>YouTube</title>
<style>html,body{margin:0;height:100%;overflow:hidden}iframe{display:block;border:0;width:100%;height:100%}</style>
<iframe src="${attribute(player)}" title="YouTube" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>
`

export function serveEmbedRelay(req, res) {
  if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405).end(); return }
  const player = embedRelayPlayer(req.url)
  if (!player) { res.writeHead(404).end(); return }
  const body = Buffer.from(page(player))
  // The player is told where it is shown: with no referrer it refuses to play at all.
  res.writeHead(200, {'content-type': 'text/html; charset=utf-8', 'content-length': body.length, 'cache-control': 'no-store',
    'content-security-policy': policy, 'referrer-policy': 'strict-origin-when-cross-origin', 'x-content-type-options': 'nosniff'})
  res.end(req.method === 'HEAD' ? undefined : body)
}
