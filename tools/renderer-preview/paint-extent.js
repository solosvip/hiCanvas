// How far, in screen pixels, an element may paint outside its box. The extent of shadows
// and filters is unknown, so they may paint anywhere. The one exception is the outline of
// a board's labels: copies of the letters without blur, moved by a known distance.
const none = value => !value || value === 'none'
const scaleOf = element => {
  const matrix = element.getScreenCTM?.()
  return matrix ? Math.hypot(matrix.a, matrix.b) : element.getBoundingClientRect().width / element.offsetWidth
}
export function paintsOutside(element) {
  const { boxShadow, textShadow, filter } = getComputedStyle(element)
  if (!none(boxShadow) || !none(filter)) return Infinity
  if (none(textShadow)) return 0
  if (!element.closest?.('[data-text-outline]')) return Infinity
  const copies = textShadow.split(/,(?![^(]*\))/).map(copy => [...copy.matchAll(/(-?[\d.]+)px/g)].map(match => Math.abs(match[1])))
  const reach = Math.max(...copies.flatMap(copy => copy.slice(0, 2))) * scaleOf(element)
  return copies.every(copy => copy[2] === 0) && reach > 0 ? reach : Infinity
}
export const grown = (box, by) => by === Infinity ? { x: 0, y: 0, width: innerWidth, height: innerHeight } : { x: box.x - by, y: box.y - by, width: box.width + by * 2, height: box.height + by * 2 }
