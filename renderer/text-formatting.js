// What the format bar can do to the text being edited. Works on the live editor
// it is given; the document itself is saved by the editing session. Their names are in the
// renderer's words (text.formats, by `id`).
export const textFormats = Object.freeze([
  ['bold', 'B', 'toggleBold'], ['italic', 'I', 'toggleItalic'], ['code', 'E', 'toggleCode'],
  ['link', 'Shift+K', null], ['bulletList', 'Shift+8', 'toggleBulletList'], ['highlight', 'Shift+H', 'toggleHighlight'],
].map(([id, keys, command]) => Object.freeze({ id, keys, command })))

export const isFormatActive = (editor, id) => editor.isActive(id)
export function toggleFormat(editor, id) {
  const { command } = textFormats.find(format => format.id === id)
  editor.chain()[command]().run()
}

// The unbroken stretch of one link around a position. A position between two
// links belongs to the one on the asked side.
function linkAround($pos, side) {
  const { parent, parentOffset } = $pos
  const type = parent.type.schema.marks.link, stretches = []
  parent.forEach((child, offset) => {
    const mark = type.isInSet(child.marks), last = stretches.at(-1), end = offset + child.nodeSize
    if (mark && last && last.end === offset && last.mark.eq(mark)) last.end = end
    else if (mark) stretches.push({ start: offset, end, mark })
  })
  const around = stretches.filter(stretch => stretch.start <= parentOffset && parentOffset <= stretch.end)
  const found = side === 'after' ? around.at(-1) : around[0]
  return found ? { from: $pos.start() + found.start, to: $pos.start() + found.end, href: found.mark.attrs.href || '' } : null
}

// What the link panel edits: the whole link when the caret or the selection is
// inside one, otherwise the selected text. A caret outside links has nothing.
export function linkTarget(editor) {
  const { from, to, empty, $from, $to } = editor.state.selection
  if (empty) return linkAround($from, 'before')
  const first = linkAround($from, 'after'), last = linkAround($to, 'before')
  if (first && last && first.from === last.from && $from.sameParent($to)) return first
  return { from, to, href: editor.getAttributes('link').href || '' }
}

// '' removes the link. The user's own selection is put back afterwards.
export function setLink(editor, { from, to }, href) {
  const { selection } = editor.state, chain = editor.chain().setTextSelection({ from, to })
  return (href ? chain.setLink({ href }) : chain.unsetLink())
    .command(({ tr }) => { tr.setSelection(selection.map(tr.doc, tr.mapping)); return true }).run()
}
