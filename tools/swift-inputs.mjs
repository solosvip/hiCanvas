// What the Swift shell's own tests run on (#883): its package, the helper they start and the look into the built program,
// each with every file it loads. As one number: a pull request whose files have all passed before leaves those tests out
// (checks.yml). The round after a merge runs them always, for what no file here tells: the Swift those machines have.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join, posix } from 'node:path'
import { fileURLToPath } from 'node:url'

const loads = /^\s*(?:import|export)\b[^'"()]*?['"](\.[^'"]+)['"]|\bimport\(\s*['"](\.[^'"]+)['"]\s*\)/gm

// The project's own files that `entries` load, whatever way they do; packages are not followed.
export function loadedFiles(root, entries) {
  const seen = new Set(), next = [...entries]
  while (next.length) {
    const path = next.pop()
    if (seen.has(path)) continue
    seen.add(path)
    const text = readFileSync(join(root, path), 'utf8')
    for (const [, stated, later] of text.matchAll(loads)) next.push(posix.join(posix.dirname(path), stated ?? later))
  }
  return [...seen].sort()
}

export function swiftInputs(root) {
  const shell = execFileSync('git', ['-C', root, 'ls-files', '-z', 'desktop/mac'], { encoding: 'utf8' }).split('\0').filter(Boolean)
  return [...shell, ...loadedFiles(root, ['desktop/helper.mjs', 'tools/shell-control.mjs'])].sort()
}

export function inputsNumber(root, files = swiftInputs(root)) {
  const hash = createHash('sha256')
  for (const path of files) hash.update(`${path}\0`).update(readFileSync(join(root, path))).update('\0')
  return hash.digest('hex').slice(0, 20)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(inputsNumber(fileURLToPath(new URL('../', import.meta.url))))
