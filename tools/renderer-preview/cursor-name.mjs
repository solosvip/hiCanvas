// The canvas cursor as the checks read it (#302): one of hiCanvas's pictures by its
// kind, a resize or turn picture with its angle on the screen in whole degrees
// ("resize 45"); a system cursor by its name, auto read as default.
export function cursorName(value) {
  const picture = /^url\("?data:image\/svg\+xml,([^")]*)"?\)/.exec(value)?.[1]
  if (!picture) return value === 'auto' ? 'default' : value
  const svg = decodeURIComponent(picture), kind = /data-cursor="([^"]+)"/.exec(svg)?.[1], angle = Number(/rotate\(([-\d.]+)/.exec(svg)?.[1])
  return kind === 'resize' || kind === 'rotate' ? `${kind} ${Math.round(angle) % 360}` : kind
}
