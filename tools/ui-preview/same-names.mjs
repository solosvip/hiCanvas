// A script with each variable called by where it first appears (_1, _2, …) rather than by what the
// minifier called it. The minifier picks names by how often each letter is used in all it packs, so
// an edit elsewhere in content-channel/ renames some, and the fingerprint of an exported page changed
// though nothing in the player had (#799). Only names of one or two characters are renamed; property
// names, strings, numbers and everything else stay as they are written.
import { parse } from '@babel/parser'

// Where a node keeps a property's name, which is no variable's.
const propertyName = {
  MemberExpression: 'property', OptionalMemberExpression: 'property', ObjectProperty: 'key', ObjectMethod: 'key',
  ClassMethod: 'key', ClassProperty: 'key',
}

export function sameNames(script) {
  const found = [], shorthand = new Set()
  const visit = node => {
    if (!node || typeof node.type !== 'string') return
    if (node.type === 'Identifier') {
      if (node.name.length <= 2) found.push(node)
      return
    }
    // `{ab}` is both the property and the variable: the property keeps its name.
    if (node.shorthand) shorthand.add(node.value.type === 'AssignmentPattern' ? node.value.left : node.value)
    const skipped = node.computed ? undefined : propertyName[node.type]
    for (const [key, part] of Object.entries(node)) {
      if (key === skipped) continue
      if (Array.isArray(part)) part.forEach(visit)
      else if (part && typeof part === 'object') visit(part)
    }
  }
  visit(parse(script).program)
  found.sort((a, b) => a.start - b.start)
  const names = new Map()
  let written = '', from = 0
  for (const node of found) {
    if (!names.has(node.name)) names.set(node.name, `_${names.size + 1}`)
    const name = names.get(node.name)
    written += script.slice(from, node.start) + (shorthand.has(node) ? `${node.name}:${name}` : name)
    // A node with a default or a type ends past its name.
    from = node.start + node.name.length
  }
  return written + script.slice(from)
}

// Every copy of the offline player in an exported page, told by its first line.
const player = /(<script>\/\/ hiCanvas offline-slides-bundle sha256:\n)([\s\S]*?)(<\/script>)/g
export const samePlayer = html => html.replaceAll(player, (all, head, script, tail) => head + sameNames(script) + tail)
