// What a check reads soon after a step, on a rule of the board's with a time in it ("on the object
// for less than 320 ms"), says something only when the machine was as quick as that: a busy one in
// the cloud spent longer between two steps, and the board rightly answered as for a rest (#714).
// `steps` takes the steps and gives what it read; when that took `limit` ms or longer it is done
// over, `times` at most. What each try needs around it, not counted, is `before` and `after`. Where the page
// notes itself when it heard of each step, `took` gives from what was read how long they took there: telling
// it of a step and asking for what came of it take a busy machine longer than the steps (#883). Whether
// the answer is right is the check's to say: one read in time is never read again.
export async function inTime(steps, limit, { times = 6, now = () => performance.now(), took, before, after } = {}) {
  for (let time = 1; ; time++) {
    await before?.()
    const from = now(), read = await steps(), spent = took ? took(read) : now() - from
    await after?.()
    if (spent < limit) return read
    if (time < times) continue
    throw new Error(`机器太慢：${times} 次都没能在 ${limit} 毫秒里走完这几步（最后一次 ${Math.round(spent)} 毫秒），没有读数可比。`)
  }
}
