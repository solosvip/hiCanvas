import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { addedLines, parseHunks } from './git-diff.mjs'

const scratch = new URL('../.scratch/', import.meta.url).pathname
// git diff --no-index exits 1 when the files differ; the diff is still its output.
function diffFiles(root) {
  try {
    return execFileSync('git', ['diff', '--no-index', '-U0', 'old', 'now'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  } catch (error) {
    return error.stdout
  }
}

test('改动的段落：读出每段删了哪几行、加了哪几行', t => {
  const root = mkdtempSync(join(scratch, 'git-diff-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const old = Array.from({ length: 10 }, (_, i) => `line ${i + 1}`)
  const now = [...old.slice(0, 2), 'changed 3', ...old.slice(3, 6), 'new a', 'new b', old[6], old[7], old[9]]
  writeFileSync(join(root, 'old'), `${old.join('\n')}\n`)
  writeFileSync(join(root, 'now'), `${now.join('\n')}\n`)
  const hunks = parseHunks(diffFiles(root))
  const spans = hunks.map(({ oldStart, oldCount, newStart, newCount }) => [oldStart, oldCount, newStart, newCount])
  assert.deepEqual(spans, [[3, 1, 3, 1], [6, 0, 7, 2], [9, 1, 10, 0]])
  assert.deepEqual(hunks[1].added, ['new a', 'new b'])
  // A line of code that itself begins with "++" shows as "+++" in the diff.
  writeFileSync(join(root, 'now'), `${['++n', ...old.slice(1)].join('\n')}\n`)
  assert.deepEqual(parseHunks(diffFiles(root)).map(hunk => [hunk.removed, hunk.added]), [[['line 1'], ['++n']]])
})

test('从几个文件的 git diff -U0 取出加进来的行和它在新文件里的行号；删掉的文件、文件头不算', () => {
  const diff = [
    'diff --git a/src/a.js b/src/a.js', 'index 1..2 100644', '--- a/src/a.js', '+++ b/src/a.js',
    '@@ -2,0 +3,2 @@', '+one', '+two', '@@ -9 +11 @@', '-old', '+eleven',
    'diff --git a/gone.js b/gone.js', 'deleted file mode 100644', '--- a/gone.js', '+++ /dev/null', '@@ -1 +0,0 @@', '-bye',
    'diff --git a/old.css b/new name.css', 'similarity index 90%', 'rename from old.css', 'rename to new name.css',
    '--- a/old.css', '+++ b/new name.css\t', '@@ -1 +1,2 @@', '-a{}', '++++ plus at the start', '+++ counter',
    'diff --git a/pic.png b/pic.png', 'Binary files a/pic.png and b/pic.png differ',
  ].join('\n')
  assert.deepEqual(addedLines(diff), [
    { path: 'src/a.js', line: 3, text: 'one' },
    { path: 'src/a.js', line: 4, text: 'two' },
    { path: 'src/a.js', line: 11, text: 'eleven' },
    { path: 'new name.css', line: 1, text: '+++ plus at the start' },
    { path: 'new name.css', line: 2, text: '++ counter' },
  ])
})
