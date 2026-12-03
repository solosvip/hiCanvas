// The canvas cursors as CSS (#302). Every picture is an icon of the canvas's one icon
// family, Lucide (DESIGN.md「图标」), at its own 24 px with a light rim and the soft
// shadow macOS gives its cursors, on a 32 px square: at 24 px its 2-px lines fall on
// whole pixels. The isolated legacy app turns its resize and turn cursors to any angle
// (2026-12-03, C01-C19); here one resize icon turns. Lucide has no turn cursor; ours
// (./icons.js) is drawn to its rules. Text and links keep the system's cursors.
import { Hand, HandGrab, MousePointer, Move, MoveHorizontal, Plus, ZoomIn } from 'lucide'
import { RotateCorner } from './icons.js'
import { cursorInk, cursorRim, cursorShadow, cursorRimWidth, cursorShadowBlur, cursorShadowOffset } from './text-tokens.js'

const SIZE = 32, ICON = 24, MIDDLE = SIZE / 2, LINE = 2
const element = ([tag, attributes]) => `<${tag}${Object.entries(attributes).map(([name, value]) => ` ${name}="${value}"`).join('')}/>`
// The rim first, the icon's lines widened by a rim each side, then the icon itself. Only
// the pointer is solid, as a pointer is; Lucide's lines are not drawn to be filled, so
// every other cursor stays lines (gloves filled showed slivers at 2x, 2026-12-03).
function picture(icon, fill = 'none') {
  const body = icon.map(element).join(''), round = 'stroke-linecap="round" stroke-linejoin="round"'
  return `<g transform="translate(${(SIZE - ICON) / 2} ${(SIZE - ICON) / 2})">`
    + `<g fill="${fill === 'none' ? 'none' : cursorRim}" stroke="${cursorRim}" stroke-width="${LINE + 2 * cursorRimWidth}" ${round}>${body}</g>`
    + `<g fill="${fill}" stroke="${cursorInk}" stroke-width="${LINE}" ${round}>${body}</g></g>`
}

// hot: where the pointer is, on the 32 px square. Pictures that turn are drawn at angle
// 0 and turn about the middle, where their hot spot is: resize along x, rotate around
// the top left corner. fallback: the system cursor if the picture cannot be shown.
const pictures = {
  default: { hot: [7, 7], fallback: 'default', body: picture(MousePointer, cursorInk) },
  resize: { hot: [16, 16], body: picture(MoveHorizontal) },
  rotate: { hot: [16, 16], fallback: 'crosshair', body: picture(RotateCorner) },
  move: { hot: [16, 16], fallback: 'move', body: picture(Move) },
  cross: { hot: [16, 16], fallback: 'crosshair', body: picture(Plus) },
  zoom: { hot: [15, 15], fallback: 'zoom-in', body: picture(ZoomIn) },
  grab: { hot: [16, 16], fallback: 'grab', body: picture(Hand) },
  grabbing: { hot: [16, 16], fallback: 'grabbing', body: picture(HandGrab) },
}
const system = new Set(['text', 'pointer'])
export const canvasCursorKinds = Object.freeze([...Object.keys(pictures), ...system])

const opacity = (parseInt(cursorShadow.slice(7) || 'ff', 16) / 255).toFixed(3)
const shadow = `<filter id="s" x="-25%" y="-25%" width="150%" height="150%"><feDropShadow dx="0" dy="${cursorShadowOffset}" stdDeviation="${cursorShadowBlur}" flood-color="${cursorShadow.slice(0, 7)}" flood-opacity="${opacity}"/></filter>`
// Parentheses and quotes are escaped as well: the value stays one token for CSS.
const encode = svg => encodeURIComponent(svg).replace(/[()']/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
const RESIZE = ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'], turns = new Set(['resize', 'rotate'])
const cache = new Map()

// A cursor as data, { kind, rotation }, as CSS for the canvas. rotation is in radians
// on the screen; it is kept to a tenth of a degree.
export function canvasCursorStyle({ kind, rotation = 0 }) {
  if (system.has(kind)) return kind
  const picture = pictures[kind]
  if (!picture) throw new Error(`没有这种画布光标：${kind}`)
  const degrees = turns.has(kind) ? Math.round(((rotation * 180 / Math.PI) % 360 + 360) % 360 * 10) / 10 % 360 : 0, key = `${kind} ${degrees}`
  if (cache.has(key)) return cache.get(key)
  const fallback = picture.fallback ?? RESIZE[Math.round(degrees / 45) % 4]
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}" data-cursor="${kind}"><defs>${shadow}</defs><g filter="url(#s)"><g transform="rotate(${degrees} ${MIDDLE} ${MIDDLE})">${picture.body}</g></g></svg>`
  const style = `url("data:image/svg+xml,${encode(svg)}") ${picture.hot[0]} ${picture.hot[1]}, ${fallback}`
  cache.set(key, style)
  return style
}
