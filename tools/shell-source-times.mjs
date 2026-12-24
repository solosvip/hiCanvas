// Gives the Swift shell's sources times that follow from what is in them (#918). On a fresh checkout every file is new,
// so a build kept from an earlier round (checks.yml) would be made again from its start; with the same time for the same
// content SwiftPM builds only what changed. It changes files' times, so it runs on a cloud machine's checkout alone.
//   node tools/shell-source-times.mjs
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, utimesSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// In seconds, some time between 2001 and 2017.
export const timeOf = bytes => 1e9 + createHash('sha256').update(bytes).digest().readUInt32BE(0) % 5e8

// The files of the shell that git knows: what was built from them (desktop/mac/.build) keeps its own times.
export function stampSources(root, folder = 'desktop/mac') {
  const files = execFileSync('git', ['-C', root, 'ls-files', '-z', folder], { encoding: 'utf8' }).split('\0').filter(Boolean)
  for (const path of files) {
    const file = join(root, path), at = timeOf(readFileSync(file))
    utimesSync(file, at, at)
  }
  return files
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!process.env.GITHUB_ACTIONS) throw new Error('只在云端机器上改源码的时间：本机不动。')
  const files = stampSources(resolve(fileURLToPath(new URL('..', import.meta.url))))
  console.log(`按内容定了 ${files.length} 个 Swift 外壳源文件的时间`)
}
