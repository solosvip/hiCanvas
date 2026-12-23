// The waits of the content security gate (probe.js). A busy machine takes many times longer than an idle one to
// load a page or to hear from it (#840). Each wait is for something that has to happen, so a long one passes
// nothing a short one would not: a gate that is broken still fails, and says which step never came.
export const gatePatience = 60000

export async function gateWait(what, ready, { seen = () => '', limit = gatePatience, pause = 20, now = () => performance.now() } = {}) {
  const started = now()
  while (now() - started < limit) {
    if (ready()) return Math.round(now() - started)
    await new Promise(resolve => setTimeout(resolve, pause))
  }
  throw new Error(`内容安全门禁等待超时：${what}（等了 ${limit / 1000} 秒，${seen() || '一直没等到'}）`)
}
