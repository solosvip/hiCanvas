// The steps of the resource conflicts check that have no limit of their own, each given one, so that a
// stuck run says which case it was in and what it waited for (#735).
export function stepLimits(ms = 30000) {
  let testCase = '开场'
  async function within(step, work, limit = ms) {
    let timer
    const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${testCase}：等「${step}」${limit / 1000} 秒没回`)), limit) })
    try { return await Promise.race([work, late]) } finally { clearTimeout(timer) }
  }
  return { within, at: name => { testCase = name }, here: () => testCase }
}
