import { CLIPBOARD_PAGE } from './validate.js'

// What other apps paste from a copy (#429, the user's choice of 2026-12-04; legacy pastes a
// space): the words written in the copied objects (notes, text, the words in shapes and on
// arrows), one paragraph a line, a list item after "• " or its number and indented as nested.
// Objects follow in reading order, top to bottom then left to right, a frame's or group's own
// after it, an empty line between two. Objects without words add nothing; none, nothing at all.

const inline = (nodes = []) => nodes.map(node => node.type === 'text' ? node.text : node.type === 'hardBreak' ? '\n' : '').join('')

function blockLines(node, depth) {
  const pad = '  '.repeat(depth)
  if (node.type === 'paragraph' || node.type === 'heading') return inline(node.content).split('\n').map(line => line && pad + line)
  if (node.type !== 'bulletList' && node.type !== 'orderedList') return []
  const inner = '  '.repeat(depth + 1)
  return (node.content || []).flatMap((item, i) => {
    const marker = node.type === 'bulletList' ? '• ' : `${(node.attrs?.start ?? 1) + i}. `
    const [first = '', ...rest] = (item.content || []).flatMap(child => blockLines(child, depth + 1))
    return [(pad + marker + (first.startsWith(inner) ? first.slice(inner.length) : first)).trimEnd(), ...rest]
  })
}

function shapeLines(shape) {
  const lines = (shape.props?.richText?.content || []).flatMap(block => blockLines(block, 0))
  while (lines.length && !lines.at(-1).trim()) lines.pop()
  while (lines.length && !lines[0].trim()) lines.shift()
  return lines
}

export function clipboardText(content) {
  const children = new Map()
  for (const shape of content.shapes) if (shape.parentId !== CLIPBOARD_PAGE) children.set(shape.parentId, [...children.get(shape.parentId) || [], shape])
  const inPlace = shapes => [...shapes].sort((a, b) => a.y - b.y || a.x - b.x)
  const visit = shape => [shapeLines(shape), ...inPlace(children.get(shape.id) || []).flatMap(visit)]
  const roots = content.shapes.filter(shape => shape.parentId === CLIPBOARD_PAGE)
  return inPlace(roots).flatMap(visit).filter(lines => lines.length).map(lines => lines.join('\n')).join('\n\n')
}
