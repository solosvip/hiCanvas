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

// What the page is doing, asked when a step is late: whether it still draws frames, where the focus
// is, how many dialogs are open and what each video is at. The answer comes within `ms`.
export const pageDoing = (ms = 2000) => `new Promise(done => {
  const say = frames => done({ frames, shown: document.visibilityState, focus: document.activeElement?.outerHTML.slice(0, 120),
    dialogs: document.querySelectorAll('[role="dialog"]').length,
    videos: [...document.querySelectorAll('video')].map(v => ({ readyState: v.readyState, seeking: v.seeking, paused: v.paused, time: v.currentTime })) })
  const late = setTimeout(() => say('${ms / 1000} 秒没有出一帧画面'), ${ms})
  requestAnimationFrame(() => { clearTimeout(late); say('照常出帧') })
})`
