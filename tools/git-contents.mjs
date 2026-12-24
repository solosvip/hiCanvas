import { execFileSync } from 'node:child_process'

// The text git holds under each of `specs` (`:path` what is staged, `HEAD:path` a commit's), as a Map that
// leaves out what git has nothing for. One git reads them all: one for each file of the repository made a
// commit wait for minutes on a busy machine (#855).
export function gitContents(specs, { cwd, env = process.env }) {
  const contents = new Map()
  if (!specs.length) return contents
  // Each ended by a NUL, the one character no path has.
  const answer = execFileSync('git', ['cat-file', '--batch', '-z'], {
    cwd, env, input: specs.map(spec => `${spec}\0`).join(''), stdio: ['pipe', 'pipe', 'ignore'], maxBuffer: 1024 ** 3,
  })
  let at = 0
  for (const spec of specs) {
    const missing = Buffer.from(`${spec} missing\n`)
    if (answer.subarray(at, at + missing.length).equals(missing)) { at += missing.length; continue }
    // A line with the object's name, its kind and its size, then that many bytes and a line end.
    const start = answer.indexOf('\n', at) + 1, [, kind, size] = answer.toString('utf8', at, start - 1).split(' '), end = start + Number(size)
    if (kind !== 'blob' || answer[end] !== 10) throw new Error(`git 没有给出这个文件的内容：${spec}`)
    contents.set(spec, answer.toString('utf8', start, end))
    at = end + 1
  }
  return contents
}

// Reads any of `paths` as it is staged. One git cannot give is an error, never an empty file.
export function stagedReader(paths, options) {
  const contents = gitContents(paths.map(path => `:${path}`), options)
  return path => {
    if (!contents.has(`:${path}`)) throw new Error(`暂存区里读不到这个文件：${path}`)
    return contents.get(`:${path}`)
  }
}
