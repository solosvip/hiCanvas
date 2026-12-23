// Which share of a native check this run is, from HICANVAS_NATIVE_PART (say 2/3, #316):
// tools/run-native-checks.mjs sets it so one long check can run on several machines at
// once. Unset, the run is the whole check. Written wrong, a share would run nothing and
// pass, so it stops instead.
export function nativePart() {
  const text = process.env.HICANVAS_NATIVE_PART || '1/1'
  const [part, parts] = text.split('/').map(Number)
  if (!(Number.isInteger(part) && Number.isInteger(parts) && part >= 1 && part <= parts)) throw new Error(`HICANVAS_NATIVE_PART 写成「第几份/共几份」，比如 2/3，现在是 ${text}。`)
  return { part, parts, mine: index => index % parts === part - 1 }
}

// The pieces ({ id, seconds }) one share of a check runs: longest first, each to the share with
// the least so far, so the shares end about together; with its total seconds.
export function shareOut(pieces, part, parts) {
  const loads = Array.from({ length: parts }, () => ({ total: 0, ids: [] }))
  for (const piece of [...pieces].sort((a, b) => b.seconds - a.seconds || a.id.localeCompare(b.id))) {
    const least = loads.reduce((best, load) => load.total < best.total ? load : best)
    least.total += piece.seconds
    least.ids.push(piece.id)
  }
  return { ids: loads[part - 1].ids, seconds: loads[part - 1].total }
}

// How long each case of a check takes, in its output (NATIVE-CASE <check> <case> <seconds>),
// to split the long ones evenly over machines (#328); tools/run-native-checks.mjs shows them
// on the cloud machines. A case runs from its start to the next one's start, or to done(),
// which may name it once it is known what it was.
export function caseClock(check) {
  let current = null, since = 0
  const done = name => { if (current !== null) console.log(`NATIVE-CASE ${check} ${name ?? current} ${((performance.now() - since) / 1000).toFixed(1)}`); current = null }
  return { start: name => { done(); current = name; since = performance.now() }, done }
}

// The stages of a check that several machines go through together (#883), each begun on a board of its own, as the one
// before it may run elsewhere. Asked before every stage, in the order they are written: true when it is this share's,
// every n-th, which is then timed. `done` at the end says how many were asked for and how many of them it ran; a share
// that got none has checked nothing, and fails.
export function stages(check, { part, parts, mine } = nativePart()) {
  const clock = caseClock(check)
  let asked = 0, ran = 0
  const stage = name => {
    if (!mine(asked++)) return false
    ran++
    clock.start(name)
    return true
  }
  stage.done = () => {
    clock.done()
    if (asked && !ran) throw new Error(`${check} 只有 ${asked} 段，分成 ${parts} 份，第 ${part} 份什么都没跑。`)
    return { asked, ran }
  }
  return stage
}
// For a check run as part of another, which goes through all of its stages.
export const everyStage = () => true

// Shares of one check that run on the same machine at once (#321) each keep their
// output, results and screenshots, in a folder of their own.
export function partFolder(path) {
  const { part, parts } = nativePart()
  return parts > 1 ? `${path}-${part}-of-${parts}` : path
}
