// Reading the hunks of one file in a `-U0` git diff. Each hunk is read by the counts in its
// head, so a line of code that itself begins with "+++" or "---" is not taken for a file's
// header. The local native checks choose by the hunks (tools/native-select.mjs, #322).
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
