// Reading git diff output: the files a diff lists; the hunks of one file in a `-U0` diff,
// and every line a diff of several files adds, with its file and its number in the new file. Each hunk is read by the counts
// in its head, so a line of code that itself begins with "+++" or "---" is not taken for a
// file's header. The local native checks choose by the hunks (tools/native-select.mjs, #322);
// the line width rule reads the added lines (tools/file-lines.mjs, #361).
const hunkHead = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/

// Which old lines went and which new lines came, hunk by hunk.
export function parseHunks(diff) {
  const hunks = []
  let removing = 0, adding = 0
  for (const line of diff.split('\n')) {
    const head = !removing && !adding && hunkHead.exec(line)
    if (head) {
      const hunk = {
        oldStart: +head[1], oldCount: head[2] === undefined ? 1 : +head[2],
        newStart: +head[3], newCount: head[4] === undefined ? 1 : +head[4],
        removed: [], added: [],
      }
      hunks.push(hunk)
      removing = hunk.oldCount
      adding = hunk.newCount
    } else if (removing && line.startsWith('-')) {
      hunks.at(-1).removed.push(line.slice(1))
      removing--
    } else if (adding && line.startsWith('+')) {
      hunks.at(-1).added.push(line.slice(1))
      adding--
    }
  }
  return hunks
}

// Every line the diff adds, as { path, line, text }; a deleted file adds none.
export function addedLines(diff) {
  const added = []
  for (const part of diff.split(/^(?=diff --git )/m)) {
    // The header's "+++ b/<path>" comes before any hunk; a deleted file's is "+++ /dev/null" and adds nothing.
    const path = /^\+\+\+ b\/(.*?)\t?$/m.exec(part)?.[1]
    if (!path) continue
    for (const hunk of parseHunks(part)) hunk.added.forEach((text, index) => added.push({ path, line: hunk.newStart + index, text }))
  }
  return added
}

// The files `git diff --name-status -z -M` lists: { status, path } and, for a rename or a copy, `from`.
export function parseNameStatus(text) {
  const parts = text.split('\0').filter(Boolean), list = []
  for (let i = 0; i < parts.length;) {
    const status = parts[i++][0]
    list.push(status === 'R' || status === 'C' ? { status, from: parts[i++], path: parts[i++] } : { status, path: parts[i++] })
  }
  return list
}
