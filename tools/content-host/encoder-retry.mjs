// A busy Mac may for a moment say it has no encoder to give (#840), or the decoder it gave to read a film back
// with falls over (#931): the same export on the same machine passes just before and after. The film export check
// does such a sample over, in a new page, which asks afresh (the export's library keeps a page's first answer).
// Only those answers are done over: any other failure, and a machine that still has none after the last try,
// fail the check.
const none = new RegExp(['is not supported in this environment', '不支持 (?:H\\.264 MP4|AAC 音频) ?编码', '腾不出编码器',
  "can[’']t encode (?:H\\.264 MP4|AAC audio)", 'no encoder free', 'Decoder failure', '视频这会儿解不出来',
  'can[’\']t be decoded right now'].join('|'))

export const noEncoder = error => none.test(String(error?.message ?? error))

export async function overWithoutEncoder(run, { tries = 3, pause = 10000, say = console.log } = {}) {
  for (let attempt = 1; ; attempt++) {
    try { return await run() } catch (error) {
      if (!noEncoder(error) || attempt >= tries) throw error
      say(`这台机器这会儿没给编码器或解码器，${pause / 1000} 秒后再来一遍（第 ${attempt + 1} 遍，共 ${tries} 遍）：${error.message.slice(0, 160)}`)
      await new Promise(resolve => setTimeout(resolve, pause))
    }
  }
}
