// The commits main's records were made on (tools/cloud-records.mjs), which choosing checks by them compares with. A cloud
// machine has only the commit it checks (#906): getting the whole history took a Linux machine three seconds and a Mac
// five, so the ones asked for that are not there are fetched by themselves, without what came before them.
import { execFileSync } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { readRecords } from './native-coverage.mjs'

const gitIn = root => args => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: 'pipe' })

export async function haveCommits(root, store, checks, { git = gitIn(root), rest = delay } = {}) {
  const here = commit => { try { git(['cat-file', '-e', `${commit}^{commit}`]); return true } catch { return false } }
  const missing = [...new Set(checks.flatMap(id => readRecords(store, id)).map(record => record.commit))].filter(commit => !here(commit))
  if (!missing.length) return missing
  // Only where the history is cut short already: elsewhere this would cut it.
  const alone = git(['rev-parse', '--is-shallow-repository']).trim() === 'true' ? ['--depth=1'] : []
  // A machine can be cut off from GitHub for a minute (#734): three tries, and the last one's failure is the run's.
  for (let tried = 1; ; tried++) {
    try {
      git(['fetch', '-q', '--no-tags', ...alone, 'origin', ...missing])
      return missing
    } catch (error) {
      if (tried === 3) throw new Error(`取不到执行记录那次的提交（试了 3 次）：${missing.join('、')}`, { cause: error })
      await rest(tried * 10000)
    }
  }
}
