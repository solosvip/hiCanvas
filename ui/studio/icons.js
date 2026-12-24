// The studio's own icons, drawn to Lucide's rules (a 24 grid, 2-unit lines, round ends) as lists of
// [tag, attributes]. What the agent makes has one frame with its corner open for a spark.
const open = ['path', { d: 'M21 12.2V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h6.8' }]
const spark = ['path', {
  d: 'M18.5 1.6c.5 2.6 1.3 3.4 3.9 3.9-2.6.5-3.4 1.3-3.9 3.9-.5-2.6-1.3-3.4-3.9-3.9 2.6-.5 3.4-1.3 3.9-3.9z',
  fill: 'currentColor', stroke: 'none',
}]
export const AiImage = Object.freeze([open, ['path', { d: 'm3.6 17.6 4.3-4.2a2 2 0 0 1 2.8 0l7 7' }], ['circle', { cx: 8.3, cy: 8.2, r: 1.1 }], spark])
