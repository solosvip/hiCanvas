// Some YouTube videos do not play for a page at an IP address, as the canvas's is (http://127.0.0.1), and
// play for one at a localhost name (#781). Their frame on the board shows a page of the content host's own,
// and that page frames the player. The renderer writes the page's address and the host takes nothing but
// what it writes: the format is here, once, for both.
export const EMBED_RELAY_HOST = 'embed.localhost'

const player = /^https:\/\/www\.youtube\.com\/embed\/([A-Za-z0-9_-]+)(\?[^#]*)?(?:#.*)?$/
const relayed = /^\/youtube\/([A-Za-z0-9_-]+)(\?[^#]*)?$/

// Whether a player is one of those.
export const embedRelayed = source => player.test(source)

// The page to frame instead of a player's address, of the content host on `port`; null for every other
// service, which is framed as it is.
export function embedRelayUrl(source, port) {
  const match = player.exec(source)
  return match ? `http://${EMBED_RELAY_HOST}:${port}/youtube/${match[1]}${match[2] ?? ''}` : null
}

// The player that a request for such a page (its path and query) asks to see; null for anything else.
export function embedRelayPlayer(path) {
  const match = relayed.exec(path)
  return match ? `https://www.youtube.com/embed/${match[1]}${match[2] ?? ''}` : null
}
