// Which of the checks a Mac goes through a second time after a merge (#883) are gone through now (#906). They are the
// same checks as on Linux, there for the Mac's fonts and its drawing, and all of them take three of GitHub's Macs over
// ten minutes: with five in all, whatever came next stood waiting. So one runs when the change since main's last
// records reaches a check of its kind on Linux (tools/native-select.mjs), or when it has not run on main for a day.
import { day, lastRuns } from './cloud-records.mjs'
import { selectChecks } from './native-select.mjs'

// The Linux checks that go through what `check` does: the same file and arguments, and of a check shared out piece by
// piece those with a piece of its own. `pieces` gives a check's, null for one not shared out so.
export function twins(check, others, pieces = () => null) {
  const same = others.filter(other => !other.merged && other.file === check.file && String(other.args) === String(check.args))
  const mine = pieces(check)
  return mine ? same.filter(other => pieces(other).some(piece => mine.includes(piece))) : same
}

// Of the checks `later`, those to run now, and why, one line for each. `store` holds main's last records.
export function selectLater(root, store, later, others, { rules, pieces, now = Date.now(), choose = selectChecks } = {}) {
  const pairs = later.map(check => ({ id: check.id, twins: twins(check, others, pieces).map(other => other.id) }))
  const asked = others.filter(other => pairs.some(pair => pair.twins.includes(other.id)))
  const ran = lastRuns(store), chosen = choose(root, store, asked, { rules, now }), reached = new Set(chosen.ids)
  const ids = [], lines = [...chosen.lines]
  for (const { id, twins: same } of pairs) {
    const by = same.filter(other => reached.has(other)), recent = now - Date.parse(ran[id]) <= day
    if (same.length && !by.length && recent) {
      lines.push(`${id}：不跑，改动碰不到，上次是 ${ran[id].slice(0, 16).replace('T', ' ')}（UTC）`)
      continue
    }
    ids.push(id)
    lines.push(`${id}：要跑，${by.length ? `改动碰得到 ${by.join('、')}` : '一天里没在 GitHub 的 Mac 上跑过'}`)
  }
  return { ids, lines }
}
