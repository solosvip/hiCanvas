// What a module's source imports from, read with the project's parser: the specifiers of
// its static imports and re-exports, and with { dynamic: true } also of each import(), as
// null when it is not written out. The import cycle check (tools/check-import-cycles.mjs)
// and the content channel's boundary (tools/check-renderer-boundary.mjs) both read it here.
import { parse } from '@babel/parser'

const statements = /^(?:ImportDeclaration|ExportAllDeclaration|ExportNamedDeclaration)$/

export function importSpecifiers(text, { dynamic = false } = {}) {
  const program = parse(text, { sourceType: 'module', plugins: ['jsx'] }).program
  const found = program.body
    .filter(statement => statements.test(statement.type) && statement.source)
    .map(statement => statement.source.value)
  const walk = node => {
    if (!node || typeof node !== 'object') return
    const call = node.type === 'CallExpression' && node.callee?.type === 'Import'
    const loaded = node.type === 'ImportExpression' ? node.source : call ? node.arguments[0] : null
    if (loaded) found.push(typeof loaded.value === 'string' ? loaded.value : null)
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach(walk)
      else walk(value)
    }
  }
  if (dynamic) walk(program)
  return found
}
