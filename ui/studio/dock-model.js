// The studio's dock and strip, the rules apart from the drawing (#946): which tools stand together
// behind one button, which of them that button shows, what the number keys press, where the dock
// stands beside the strip, and what the pen strip offers. What a tool is and hands the editor is the
// default toolbar's (ui/toolbar-items.js).

// The tools behind each grouped button, in the order they come up over it.
export const groups = Object.freeze({
  hand: Object.freeze(['select', 'hand']),
  shape: Object.freeze(['rectangle', 'ellipse', 'triangle', 'diamond', 'hexagon', 'star', 'cloud', 'heart', 'arrow', 'line']),
  pen: Object.freeze(['draw', 'highlight', 'eraser', 'laser']),
})

// The dock from left to right: a group, a button of its own ('asset' chooses pictures and videos),
// or a dividing line. What the board cannot do yet has no button (标注).
export const dockOrder = Object.freeze([
  { group: 'hand' }, { line: 'first' }, { item: 'asset' }, { item: 'frame' }, { group: 'shape' }, { group: 'pen' }, { item: 'text' }, { item: 'note' },
  { line: 'ai' }, { item: 'ai-image' }, { item: 'ai-draft' }, { item: 'ai-film' }, { item: 'ai-slides' },
])

// What each group shows: the member in hand, or else the one in hand last (at first its first).
export function shownMembers(last, current) {
  return Object.fromEntries(Object.entries(groups).map(([name, ids]) => [name, ids.includes(current) ? current : last?.[name] ?? ids[0]]))
}

// The buttons 1–9 and 0 press: what the dock shows, from left to right (feature list A37).
export const numberedIds = shown => dockOrder.filter(part => !part.line).map(part => part.group ? shown[part.group] : part.item).slice(0, 10)

// Where the dock stands, `width` of room: in the middle, moved right just enough to clear the strip
// at the bottom left, or, where the two do not fit side by side, in the middle with the strip above it.
export function dockPlace({ width, dock, strip, edge }) {
  const need = strip ? edge + strip + edge : 0
  const raised = width < need + dock + edge
  return { raised, shift: raised ? 0 : Math.max(0, need - (width - dock) / 2) }
}

// What can be chosen beside the dock for what the tool in hand will draw: a few colours, four
// weights, and for a shape whether it is filled. Only what the editor offers that tool (`styles`,
// ui/style-panel-model.js); null where the tool draws nothing to choose for.
const penTools = Object.freeze(['draw', 'highlight', 'geo', 'line', 'arrow', 'note', 'text'])
const few = Object.freeze({
  color: ['black', 'grey', 'red', 'orange', 'yellow', 'green', 'blue', 'violet'],
  size: ['s', 'm', 'l', 'xl'],
  fill: ['none', 'solid'],
})
export function penChoices(styles, toolId) {
  if (!penTools.includes(toolId)) return null
  const keys = toolId === 'geo' ? ['color', 'size', 'fill'] : ['color', 'size']
  const offered = keys.filter(key => styles[key]).map(key => [key, {
    choices: few[key].filter(choice => styles[key].choices.includes(choice)), value: styles[key].value,
  }])
  return offered.length ? Object.fromEntries(offered) : null
}
