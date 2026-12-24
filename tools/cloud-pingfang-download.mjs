// Gets Apple's download of PingFang for GitHub's Macs (cloud-pingfang.mjs), checked against its checksum.
// A lost connection or a wrong answer is tried again, for about a minute (#935); then it says the download did not happen, so
// that a run stops there instead of going on to report every Chinese word the wrong width (#754).
import { createHash } from 'node:crypto'

const TRIES = 5

export async function downloadChecked(url, sha1, { fetch = globalThis.fetch, wait = ms => new Promise(done => setTimeout(done, ms)), say = console.log } = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(120_000) })
      if (!response.ok) throw new Error(`状态 ${response.status}`)
      const bytes = Buffer.from(await response.arrayBuffer())
      if (createHash('sha1').update(bytes).digest('hex') !== sha1) throw new Error('和记下的校验值不一致')
      return bytes
    } catch (error) {
      if (attempt === TRIES) throw new Error(`苹方下载没成（试了 ${TRIES} 次，最后一次：${error.message}）。没装上它中文字宽会对不上，检查到此为止。`)
      say(`苹方下载第 ${attempt} 次没成（${error.message}），再试。`)
      await wait(5000 * 2 ** (attempt - 1))
    }
  }
}
