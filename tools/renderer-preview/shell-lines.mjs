import assert from 'node:assert/strict'

// How high and how wide the system's WebKit sets the interface's text, which only the shell shows
// (Playwright's WebKit does neither of the first two, #778, #777). Asked of the open board's page,
// with its own tokens and styles; what is measured is put there and taken away again.
const NAME = '一二三四五六七八九十甲乙' // twelve Chinese letters: what just fitted the old engine's board name
const LATIN = 'Delete ⌘⇧ 100%', CHINESE = '删除画板'
const MEASURE = `await document.fonts.ready
  const box = async (family, weight, text) => {
    const line = document.createElement('div'), mark = document.createElement('i')
    line.style.cssText = 'position:fixed;left:0;top:0;width:max-content;font-size:14px;line-height:normal'
    line.style.fontFamily = family
    line.style.fontWeight = weight
    mark.style.cssText = 'display:inline-block;width:0;height:0'
    line.append(text, mark)
    document.body.append(line)
    await document.fonts.load(weight + ' 14px ' + family, text)
    const at = line.getBoundingClientRect(), out = [at.height, mark.getBoundingClientRect().bottom - at.top]
    line.remove()
    return out
  }
  const family = getComputedStyle(document.documentElement).getPropertyValue('--font-ui-label').trim()
  const lines = []
  for (const weight of [400, 500, 600]) lines.push({ weight,
    latin: await box(family, weight, latin), system: await box('system-ui', weight, latin),
    chinese: await box(family, weight, chinese), pingfang: await box('"PingFang SC"', weight, chinese) })
  const name = document.querySelector('.hc-conversation-trigger .ui-button-label'), was = name.textContent
  name.textContent = twelve
  const board = { needs: name.scrollWidth, has: name.clientWidth }
  name.textContent = was
  const notice = document.createElement('p')
  notice.className = 'hicanvas-toast-description'
  notice.append('一', document.createElement('br'), '二', document.createElement('br'), '三')
  document.body.append(notice)
  const toast = { height: notice.getBoundingClientRect().height, lines: 3 * parseFloat(getComputedStyle(notice).lineHeight) }
  notice.remove()
  return { lines, board, toast }`

export async function assertLines(shell) {
  const got = await shell.evaluate(MEASURE, { latin: LATIN, chinese: CHINESE, twelve: NAME })
  for (const { weight, latin, system, chinese, pingfang } of got.lines) {
    assert.deepEqual(latin, system, `${weight} 字重：纯西文一行的高度和基线不是系统字体的（#778）`)
    assert.equal(chinese[0], pingfang[0], `${weight} 字重：中文一行不是苹方的高度（#708）`)
  }
  assert.ok(got.board.needs <= got.board.has, `十二个汉字的画板名被截断（#777）：${JSON.stringify(got.board)}`)
  assert.equal(got.toast.height, got.toast.lines, '提示卡正文的行高带小数，被系统 WebKit 抹掉了（#778）')
  return got
}
