// No source file may reach itself through its imports (#363). Modules that import each
// other cannot be understood, replaced or loaded on their own, and a low module that
// imports a high one turns the layers around (AGENTS.md B). Static imports and re-exports
// between the repository's own files are followed; packages and import() are not.
import { posix } from 'node:path'
import { importSpecifiers } from './source-imports.mjs'

const source = /\.(?:[cm]?js|jsx)$/
const suffixes = ['', '.js', '.mjs', '.jsx', '/index.js']

// What is wrong with `contents` (path → text of every file): one message for each group of
// files that import each other, naming one way round it.
export function checkImportCycles(contents) {
  const graph = new Map(), errors = []
  for (const [path, text] of contents) {
    if (!source.test(path)) continue
    try {
      graph.set(path, imports(path, text, contents))
    } catch (error) {
      errors.push(`${path}：读不出它的引用（${error.message.split('\n')[0]}）。`)
    }
  }
  for (const group of groupsOfCycles(graph)) {
    errors.push(`模块互相引用（循环依赖）：${loopThrough(group, graph).join(' → ')}。`
      + '按职责理清方向：低层模块不引用高层，公开入口只转出、不被内部模块引回。')
  }
  return errors
}

// The repository's files `path` imports or re-exports from.
function imports(path, text, contents) {
  const found = new Set()
  for (const specifier of importSpecifiers(text)) {
    if (!specifier.startsWith('.')) continue
    const base = posix.normalize(posix.join(posix.dirname(path), specifier))
    const target = suffixes.map(suffix => base + suffix).find(candidate => contents.has(candidate) && source.test(candidate))
    if (target) found.add(target)
  }
  return [...found]
}

// Groups of files each of which reaches every other (Tarjan), and a file importing itself.
function groupsOfCycles(graph) {
  const index = new Map(), low = new Map(), stack = [], onStack = new Set(), groups = []
  let next = 0
  const visit = file => {
    index.set(file, next)
    low.set(file, next++)
    stack.push(file)
    onStack.add(file)
    for (const target of graph.get(file) || []) {
      if (!index.has(target)) {
        visit(target)
        low.set(file, Math.min(low.get(file), low.get(target)))
      } else if (onStack.has(target)) {
        low.set(file, Math.min(low.get(file), index.get(target)))
      }
    }
    if (low.get(file) !== index.get(file)) return
    const group = []
    let member
    do {
      member = stack.pop()
      onStack.delete(member)
      group.push(member)
    } while (member !== file)
    if (group.length > 1 || graph.get(file).includes(file)) groups.push(group.sort())
  }
  for (const file of [...graph.keys()].sort()) if (!index.has(file)) visit(file)
  return groups
}

// One way round a group: from its first file, the shortest way back, ending where it began.
function loopThrough(group, graph) {
  const members = new Set(group), start = group[0], cameFrom = new Map(), queue = [start]
  for (const file of queue) {
    for (const target of graph.get(file)) {
      if (target === start) {
        const loop = [start]
        for (let at = file; at !== start; at = cameFrom.get(at)) loop.splice(1, 0, at)
        return [...loop, start]
      }
      if (members.has(target) && !cameFrom.has(target)) {
        cameFrom.set(target, file)
        queue.push(target)
      }
    }
  }
  return group
}
