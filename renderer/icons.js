// hiCanvas's own icons, only where Lucide, the canvas's one icon family, has none
// (DESIGN.md「图标」). Each is drawn to Lucide's rules: a 24 grid, 2-unit lines with
// round ends and joins, at least 1 unit clear of the edge and 2 between parts. They have
// the same form as the icons of `lucide`, a list of [tag, attributes], so either kind
// is used the same way. A part filled with currentColor is a solid sample of a style.
// This file is the renderer's icon entry: the icons, their frame and the writing of an icon
// as SVG text. It imports nothing, so the interface uses it too (AGENTS.md H段).

// How every icon is drawn, Lucide's frame: a 24 grid, 2-unit lines in currentColor with
// round ends and joins.
export const iconFrame = Object.freeze({
  viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
})
const written = values => Object.entries(values).map(([name, value]) => ` ${name}="${value}"`).join('')

// An icon of either kind as a standalone SVG; its colour is currentColor, black where
// nothing sets one, so it also serves as an image or a mask.
export function iconMarkup(icon) {
  const body = icon.map(([tag, values]) => `<${tag}${written(values)}/>`).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"${written(iconFrame)}>${body}</svg>`
}

// An SVG as a data address. Brackets and quotes are escaped as well, so the address stays
// one token inside CSS url().
export const svgAddress = svg => `data:image/svg+xml,${encodeURIComponent(svg).replace(/[()']/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`

const solid = { fill: 'currentColor' }
const tint = { fill: 'currentColor', 'fill-opacity': '.35' }

// The turn cursor at a top left corner: a quarter turn bowed out towards the corner, a
// head on each end, centred on the grid so it turns about its middle (#302).
export const RotateCorner = Object.freeze([
  ['path', { d: 'M8 19A11 11 0 0 1 19 8' }],
  ['path', { d: 'm5 16 3 3 3-3' }],
  ['path', { d: 'm16 5 3 3-3 3' }],
])

// The laser pointer: a stick and the spot it lights, with rays (#359).
export const Laser = Object.freeze([
  ['path', { d: 'm3 21 8-8' }],
  ['circle', { cx: '15', cy: '9', r: '1.5' }],
  ['path', { d: 'M15 4V2M18.5 5.5 20 4M20 9h2M18.5 12.5 20 14M11.5 5.5 10 4' }],
])

// Shapes of the geometry tool that Lucide does not draw: the stadium, as wide as Lucide's
// rectangle, and the two slanted parallelograms and the trapezoid, 18 wide and 14 high.
export const Oval = Object.freeze([['rect', { x: '2', y: '6', width: '20', height: '12', rx: '6' }]])
export const Rhombus = Object.freeze([['path', { d: 'M7 5h14l-4 14H3z' }]])
export const RhombusLeft = Object.freeze([['path', { d: 'M3 5h14l4 14H7z' }]])
export const Trapezoid = Object.freeze([['path', { d: 'M7 5h10l4 14H3z' }]])

// Fills: a shape over another, as in Lucide's copy. With no fill the one behind shows
// through; semi is Lucide's copy itself; solid is tinted, fill is the colour, pattern
// is hatched, lined fill is tinted and hatched.
const back = ['rect', { x: '2', y: '2', width: '14', height: '14', rx: '2' }]
const behind = ['path', { d: 'M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2' }]
const front = (paint = {}) => ['rect', { x: '8', y: '8', width: '14', height: '14', rx: '2', ...paint }]
const hatch = ['path', { d: 'm8 12 4-4M8 18 18 8M10 22l12-12M16 22l6-6' }]
export const FillNone = Object.freeze([back, front()])
export const FillSolid = Object.freeze([behind, front(tint)])
export const FillFill = Object.freeze([behind, front(solid)])
export const FillPattern = Object.freeze([behind, front(), hatch])
export const FillLinedFill = Object.freeze([behind, front(tint), hatch])

// Strokes, as circles the size of Lucide's circle and circle-dashed: drawn by hand, the
// line swells on one side as a brush stroke does; dotted, ten round dots.
const brush = 'M2 12a10 10 0 1 0 20 0a10 10 0 1 0-20 0ZM4.8 12.7a8.4 8.4 0 1 0 16.8 0a8.4 8.4 0 1 0-16.8 0Z'
export const DashDraw = Object.freeze([
  ['circle', { cx: '12', cy: '12', r: '10' }],
  ['path', { d: brush, ...solid, stroke: 'none', 'fill-rule': 'evenodd' }],
])
const round = value => Math.round(value * 100) / 100
const dot = angle => ['circle', { cx: `${round(12 + 9.5 * Math.cos(angle))}`, cy: `${round(12 + 9.5 * Math.sin(angle))}`, r: '.5' }]
export const DashDotted = Object.freeze(Array.from({ length: 10 }, (_, i) => dot((i / 5 - .5) * Math.PI)))

// Sizes as letters of strokes.
export const SizeSmall = Object.freeze([
  ['path', { d: 'M17 7.5c-.6-1.6-2.4-2.5-4.5-2.5h-1C9.1 5 7 6.5 7 8.6s1.7 3 5 3.4 5 1.4 5 3.5-2 3.5-4.5 3.5h-1c-2.1 0-3.9-.9-4.5-2.5' }],
])
export const SizeMedium = Object.freeze([['path', { d: 'M5 19V5l7 9 7-9v14' }]])
export const SizeLarge = Object.freeze([['path', { d: 'M8 5v14h8' }]])
export const SizeExtraLarge = Object.freeze([['path', { d: 'm3 5 8 14M11 5 3 19M15 5v14h6' }]])

// Arrow ends on a line from 5 to 19, as Lucide's arrow-right; no end is its minus.
export const ArrowheadTriangle = Object.freeze([['path', { d: 'M5 12h7' }], ['path', { d: 'M12 7v10l7-5z', ...solid }]])
export const ArrowheadTriangleInverted = Object.freeze([['path', { d: 'M5 12h7' }], ['path', { d: 'M19 7v10l-7-5z', ...solid }]])
export const ArrowheadSquare = Object.freeze([['path', { d: 'M5 12h6' }], ['rect', { x: '11', y: '8', width: '8', height: '8', rx: '1', ...solid }]])
export const ArrowheadDot = Object.freeze([['path', { d: 'M5 12h8' }], ['circle', { cx: '16', cy: '12', r: '3', ...solid }]])
export const ArrowheadDiamond = Object.freeze([['path', { d: 'M5 12h6' }], ['path', { d: 'm15 8 4 4-4 4-4-4z', ...solid }]])
export const ArrowheadBar = Object.freeze([['path', { d: 'M5 12h14M19 7v10' }]])

// An arrow bent into an arc; the elbow one is Lucide's corner-down-right.
export const ArrowArc = Object.freeze([['path', { d: 'M5 19A12 12 0 0 1 19 7' }], ['path', { d: 'm15 3 4 4-4 4' }]])

// A line of straight pieces between two points, as Lucide's spline is the curved one.
export const SplineLine = Object.freeze([
  ['circle', { cx: '5', cy: '19', r: '2' }],
  ['circle', { cx: '19', cy: '5', r: '2' }],
  ['path', { d: 'm5 17 4-9 6 8 4-9' }],
])

// A swatch of a colour: a solid dot.
export const ColorSwatch = Object.freeze([['circle', { cx: '12', cy: '12', r: '9', ...solid }]])

// The dot that runs along Lucide's workflow line when the data flow film style is hovered.
export const FlowPacket = Object.freeze([['circle', { cx: '7', cy: '11', r: '.5', ...solid }]])

// What AI makes: a picture, a web page, a film and slides, in one frame with its corner open for a
// spark; and the spark alone, for making it (#963).
const openFrame = ['path', { d: 'M21 12.2V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h6.8' }]
const spark = ['path', { d: 'M18.5 1.6c.5 2.6 1.3 3.4 3.9 3.9-2.6.5-3.4 1.3-3.9 3.9-.5-2.6-1.3-3.4-3.9-3.9 2.6-.5 3.4-1.3 3.9-3.9z', ...solid, stroke: 'none' }]
export const AiImage = Object.freeze([
  openFrame, ['path', { d: 'm3.6 17.6 4.3-4.2a2 2 0 0 1 2.8 0l7 7' }], ['circle', { cx: '8.3', cy: '8.2', r: '1.1' }], spark,
])
export const AiPage = Object.freeze([openFrame, ['path', { d: 'M3 9h8.4' }], ['path', { d: 'M8.5 9v12' }], spark])
export const AiFilm = Object.freeze([openFrame, ['path', { d: 'M9.8 9.4v6.2l5.2-3.1z' }], spark])
export const AiSlides = Object.freeze([
  ['path', { d: 'M21 12.2V15a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h6.8' }], ['path', { d: 'M12 17v4M8 21h8' }],
  ['path', { d: 'M7.5 13V10.5M11.5 13V8M15.5 13v-1.4' }], spark,
])
export const Spark = Object.freeze([['path', { d: 'M12 3c1.1 5.9 3.1 7.9 9 9-5.9 1.1-7.9 3.1-9 9-1.1-5.9-3.1-7.9-9-9 5.9-1.1 7.9-3.1 9-9z' }]])
