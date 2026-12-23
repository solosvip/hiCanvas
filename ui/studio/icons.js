// The studio's own icons, drawn to Lucide's rules (a 24 grid, 2-unit lines, round ends) as lists of
// [tag, attributes]. What the agent makes has one frame with its corner open for a spark.
const open = ['path', { d: 'M21 12.2V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h6.8' }]
const spark = [
  'path',
  {
    d: 'M18.5 1.6c.5 2.6 1.3 3.4 3.9 3.9-2.6.5-3.4 1.3-3.9 3.9-.5-2.6-1.3-3.4-3.9-3.9 2.6-.5 3.4-1.3 3.9-3.9z',
    fill: 'currentColor',
    stroke: 'none',
  },
]
export const AiImage = Object.freeze([
  open,
  ['path', { d: 'm3.6 17.6 4.3-4.2a2 2 0 0 1 2.8 0l7 7' }],
  ['circle', { cx: 8.3, cy: 8.2, r: 1.1 }],
  spark,
])
export const AiPage = Object.freeze([open, ['path', { d: 'M3 9h8.4' }], ['path', { d: 'M8.5 9v12' }], spark])
export const AiFilm = Object.freeze([open, ['path', { d: 'M9.8 9.4v6.2l5.2-3.1z' }], spark])
export const AiSlides = Object.freeze([
  ['path', { d: 'M21 12.2V15a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h6.8' }],
  ['path', { d: 'M12 17v4M8 21h8' }],
  ['path', { d: 'M7.5 13V10.5M11.5 13V8M15.5 13v-1.4' }],
  spark,
])
// A mark: a seal with its number.
export const Seal = Object.freeze([
  ['rect', { x: 4, y: 4, width: 16, height: 16, rx: 5.2 }],
  ['path', { d: 'm10.5 9.6 2-1.4v7.6' }],
])
// A picture's subject kept, what was round it gone.
export const Cutout = Object.freeze([
  ['path', { d: 'M3 7.5V5a2 2 0 0 1 2-2h2.5M11 3h2M16.5 3H19a2 2 0 0 1 2 2v2.5M21 11v2M3 11v2M3 16.5V19a2 2 0 0 0 2 2M21 16.5V19a2 2 0 0 1-2 2' }],
  ['circle', { cx: 12, cy: 10.2, r: 2.9 }],
  ['path', { d: 'M6.6 21v-.6a5.4 5.4 0 0 1 10.8 0v.6' }],
])
export const Spark = Object.freeze([['path', { d: 'M12 3c1.1 5.9 3.1 7.9 9 9-5.9 1.1-7.9 3.1-9 9-1.1-5.9-3.1-7.9-9-9 5.9-1.1 7.9-3.1 9-9z' }]])
