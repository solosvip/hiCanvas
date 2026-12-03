// Reads one shell command line the way the shell would and finds its git commits (#360):
// in which folder each commit runs, whether the same line also stages files, and whether
// a commit bypasses the staging area. Words are split by the shell's rules for quotes,
// backslashes, command substitutions and heredocs, and segments by && || ; | & ( ) and new lines, so `git add`
// written inside a commit message is not mistaken for a command. cd, git -C, env and
// command prefixes and bash -c "..." are followed. A folder the reader cannot know (a
// variable or a command substitution in it) comes back as null.
// After the same reader in histyle-next, another project of this repository's owner.
import { homedir } from 'node:os'
import { isAbsolute, resolve } from 'node:path'

const stagingCommands = new Set(['add', 'rm', 'mv', 'stage'])
// git's own options whose value is the next word.
const globalOptionsWithValue = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--exec-path', '--config-env'])
// git commit options whose value is the next word (a short one only when it ends its cluster).
const commitShortWithValue = new Set(['m', 'F', 'C', 'c', 't'])
const commitLongWithValue = new Set([
  '--message', '--file', '--template', '--author', '--date', '--reuse-message', '--reedit-message',
  '--fixup', '--squash', '--cleanup', '--trailer', '--pathspec-from-file',
])
// Ways to commit what is in the working files rather than what is staged; paths after commit count too.
const bypassShort = new Set(['a', 'o', 'i', 'p'])
const bypassLong = new Set(['--all', '--only', '--include', '--interactive', '--patch'])
const prefixes = new Set(['env', 'command', 'sudo', 'time', 'nohup', 'exec', 'nice'])
const shells = new Set(['bash', 'sh', 'zsh'])

// { commits: [{ dir }], stagings: [{ dir }], bypassesStaging } for a command run in `cwd`.
export function analyzeCommand(command, cwd) {
  const result = { commits: [], stagings: [], bypassesStaging: false }
  walk(command, cwd, result)
  return result
}

function walk(command, cwd, result) {
  let current = cwd
  for (const words of splitSegments(command)) {
    const segment = skipPrefixes(words)
    if (segment[0] === 'cd') {
      current = resolveDir(segment[1] ?? '~', current)
    } else if (shells.has(segment[0])) {
      const flag = segment.findIndex((word, i) => i > 0 && /^-[a-z]*c[a-z]*$/.test(word))
      if (flag > 0 && segment[flag + 1] !== undefined) walk(segment[flag + 1], current, result)
    } else if (segment[0] === 'git') {
      const call = parseGitCall(segment.slice(1), current)
      if (call?.subcommand === 'commit') {
        result.commits.push({ dir: call.dir })
        if (bypassesStaging(call.args)) result.bypassesStaging = true
      } else if (call && stagingCommands.has(call.subcommand)) {
        result.stagings.push({ dir: call.dir })
      }
    }
  }
}

function skipPrefixes(words) {
  let rest = skipAssignments(words)
  while (rest.length && prefixes.has(rest[0])) rest = skipAssignments(rest.slice(1))
  return rest
}

function skipAssignments(words) {
  let i = 0
  while (i < words.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[i])) i += 1
  return words.slice(i)
}

function parseGitCall(tokens, cwd) {
  let dir = cwd, i = 0
  while (i < tokens.length && tokens[i].startsWith('-')) {
    if (tokens[i] === '-C') dir = resolveDir(tokens[i + 1], dir)
    i += globalOptionsWithValue.has(tokens[i]) ? 2 : 1
  }
  return i < tokens.length ? { dir, subcommand: tokens[i], args: tokens.slice(i + 1) } : null
}

function bypassesStaging(args) {
  for (let i = 0; i < args.length; i += 1) {
    const token = args[i]
    if (token === '--') return i + 1 < args.length
    if (token.startsWith('--')) {
      const [name, value] = token.split('=', 2)
      if (bypassLong.has(name)) return true
      if (commitLongWithValue.has(name) && value === undefined) i += 1
      continue
    }
    if (token.startsWith('-') && token.length > 1) {
      const flags = token.slice(1)
      for (let j = 0; j < flags.length; j += 1) {
        if (bypassShort.has(flags[j])) return true
        if (commitShortWithValue.has(flags[j])) {
          if (j === flags.length - 1) i += 1
          break
        }
      }
      continue
    }
    return true // neither an option nor its value: a path to commit
  }
  return false
}

// ~ and $HOME are known; any other variable or substitution is not.
function resolveDir(token, current) {
  if (current === null || token === undefined) return null
  const expanded = token.replace(/^~(?=\/|$)/, homedir()).replace(/^\$(?:HOME|\{HOME\})(?=\/|$)/, homedir())
  if (/[$`]/.test(expanded)) return null
  return isAbsolute(expanded) ? resolve(expanded) : resolve(current, expanded)
}

// The command as segments of words. Only what the hook needs: quotes, backslashes,
// separators and heredocs, whose bodies are skipped.
function splitSegments(text) {
  const segments = [], heredocs = []
  let words = [], word = null
  const endWord = () => {
    if (word !== null) words.push(word)
    word = null
  }
  const endSegment = () => {
    endWord()
    if (words.length) segments.push(words)
    words = []
  }
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]
    if (ch === "'") {
      const end = text.indexOf("'", i + 1), stop = end === -1 ? text.length : end
      word = (word ?? '') + text.slice(i + 1, stop)
      i = stop
    } else if (ch === '"') {
      let j = i + 1, buffer = ''
      while (j < text.length && text[j] !== '"') {
        if (text[j] === '\\' && j + 1 < text.length) {
          buffer += text[j + 1]
          j += 2
        } else {
          buffer += text[j]
          j += 1
        }
      }
      word = (word ?? '') + buffer
      i = j
    } else if ((ch === '$' && text[i + 1] === '(') || ch === '`') {
      // A command substitution stays one word, so the folder it names reads as unknown.
      const end = substitutionEnd(text, i)
      word = (word ?? '') + text.slice(i, end + 1)
      i = end
    } else if (ch === '\\') {
      if (text[i + 1] !== '\n') word = (word ?? '') + (text[i + 1] ?? '')
      i += 1
    } else if (ch === '\n') {
      endSegment()
      i = skipHeredocBodies(text, i + 1, heredocs.splice(0)) - 1
    } else if (';|&()'.includes(ch)) {
      endSegment()
    } else if (ch === '<' && text[i + 1] === '<' && text[i + 2] !== '<') {
      endWord()
      i = readHeredocDelimiter(text, i + 2, heredocs) - 1
    } else if (ch === ' ' || ch === '\t') {
      endWord()
    } else {
      word = (word ?? '') + ch
    }
  }
  endSegment()
  return segments
}

// Where the $(...) or `...` starting at `start` ends: its closing bracket or backtick.
function substitutionEnd(text, start) {
  if (text[start] === '`') {
    const end = text.indexOf('`', start + 1)
    return end === -1 ? text.length - 1 : end
  }
  let depth = 0
  for (let j = start + 1; j < text.length; j += 1) {
    if (text[j] === '(') depth += 1
    else if (text[j] === ')' && --depth === 0) return j
  }
  return text.length - 1
}

// <<EOF, <<'EOF' and <<-EOF; the body starts after the next new line.
function readHeredocDelimiter(text, start, heredocs) {
  let j = start
  const stripTabs = text[j] === '-'
  if (stripTabs) j += 1
  while (text[j] === ' ' || text[j] === '\t') j += 1
  let delimiter = ''
  while (j < text.length && !/[\s;&|<>()]/.test(text[j])) {
    if (text[j] !== "'" && text[j] !== '"') delimiter += text[j]
    j += 1
  }
  heredocs.push({ delimiter, stripTabs })
  return j
}

function skipHeredocBodies(text, start, heredocs) {
  let pos = start
  for (const { delimiter, stripTabs } of heredocs) {
    while (pos < text.length) {
      const end = text.indexOf('\n', pos)
      const line = text.slice(pos, end === -1 ? text.length : end)
      pos = end === -1 ? text.length : end + 1
      if ((stripTabs ? line.replace(/^\t+/, '') : line) === delimiter) break
    }
  }
  return pos
}
