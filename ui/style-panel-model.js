// What the style panel offers (#441), as the old one's (#435, 2026-12-07): under a tool that makes
// shapes, the styles it makes them with, whatever is chosen; nothing under the select tool, nor
// under a tool that makes none (the hand, the eraser, the laser) or an AI tool. Each with its choices
// and the value the next shape takes; the shapes in the old panel's order, four to a line: the plain
// ones, those with more corners, the leaning ones, the arrows, the rest.
export function panelStyles(styles, toolId) {
  const keys = toolId === 'select' || toolId?.startsWith('ai-') ? [] : styles.toolKeys
  return Object.fromEntries(keys.map(key => [key, { choices: orderedChoices(key, styles.styles[key].choices), value: styles.next[key] ?? null }]))
}

const geoOrder = ['rectangle', 'ellipse', 'triangle', 'diamond', 'star', 'pentagon', 'hexagon', 'octagon', 'rhombus', 'rhombus-2', 'oval', 'trapezoid',
  'arrow-left', 'arrow-up', 'arrow-down', 'arrow-right', 'cloud', 'x-box', 'check-box', 'heart']
export const orderedChoices = (key, choices) => key !== 'geo' ? choices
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
