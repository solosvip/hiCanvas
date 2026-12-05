// What the style panel offers (#441): while something is chosen, the styles it has (each that some
// of it takes); else those the tool in hand makes its shape with, none for a tool that makes none.
// The AI tools are left out: the old panel offers their frame's size there instead (C05, to come).
// Each with its choices and the value it shows, null while the chosen differ; the shapes in the old
// panel's order, four to a line: the plain ones, those with more corners, the leaning ones, the
// arrows, the rest.
export function panelStyles(styles, toolId) {
  const keys = styles.source === 'selection' ? Object.keys(styles.styles).filter(key => styles.styles[key].state !== 'unsupported')
    : toolId?.startsWith('ai-') ? [] : styles.toolKeys
  return Object.fromEntries(keys.map(key => [key, { choices: ordered(key, styles.styles[key].choices), value: styles.styles[key].value ?? null }]))
}

const geoOrder = ['rectangle', 'ellipse', 'triangle', 'diamond', 'star', 'pentagon', 'hexagon', 'octagon', 'rhombus', 'rhombus-2', 'oval', 'trapezoid',
  'arrow-left', 'arrow-up', 'arrow-down', 'arrow-right', 'cloud', 'x-box', 'check-box', 'heart']
const ordered = (key, choices) => key !== 'geo' ? choices
  : [...geoOrder.filter(geo => choices.includes(geo)), ...choices.filter(geo => !geoOrder.includes(geo))]

// The one alignment row (#441): plain text's alignment and a label's (shapes, notes) share it, so a
// choice sets both where the chosen have both. On only where they all agree.
export function alignRow(styles) {
  const keys = ['textAlign', 'align'].filter(key => styles[key])
  if (!keys.length) return null
  const values = new Set(keys.map(key => styles[key].value))
  return {
    choices: styles[keys[0]].choices, value: values.size === 1 ? [...values][0] : null,
    patch: value => Object.fromEntries(keys.map(key => [key, value])),
  }
}
