import assert from 'node:assert/strict'
import { old, unlike, upright, widths } from './host-old-looks.mjs'
import { until } from './host-window.mjs'

// A part of the window check (./host-check.mjs) on a board of its own (./host-window.mjs): what became of the board's
// requests to the Agent (#399), as the old app shows it: at the bottom right, the words of each state, and how long
// each stays. The check never connects an Agent, so a new request waits for one.
const NOTICE = '.hicanvas-toast', PARTS = `${NOTICE}-`

// How a request's notice is laid out and drawn (#399): where its words and 「关闭」 sit, their
// type and colours, and the notice's own.
const looks = `(([title, description]) => {
  const toast = title.closest('li'), close = toast.querySelector('button')
  const box = r => [r.left, r.top, r.width, r.height].map(Math.round)
  const words = element => {
    const range = document.createRange()
    range.selectNodeContents(document.createTreeWalker(element, NodeFilter.SHOW_TEXT).nextNode())
    return box(range.getBoundingClientRect())
  }
  const type = element => (s => [s.fontFamily, s.fontSize, s.fontWeight, s.lineHeight, s.color, s.webkitFontSmoothing, s.textRendering]
    .join(' | '))(getComputedStyle(element))
  return {
    toast: [box(toast.getBoundingClientRect()), (s => [s.backgroundColor, s.borderRadius, s.boxShadow].join(' | '))(getComputedStyle(toast))],
    title: [words(title), type(title)], description: [words(description), type(description)],
    close: [box(close.getBoundingClientRect()), words(close), type(close.firstElementChild || close)],
  }
})(['title', 'description'].map(name => document.querySelector('${PARTS}' + name)))`

export async function requests(it, report) {
  const { page, run, api, press, centre } = it
  await it.open()
  // As an Agent would take and finish them.
  const agent = (path, method, body) => api(`/api/agent/requests${path}`, method, body)
  const toasts = () => run(`[...document.querySelectorAll('${NOTICE}')].map(toast => ({
    words: [...toast.querySelectorAll('p')].map(line => line.textContent), live: toast.parentElement.getAttribute('aria-live'),
    box: (r => [r.right, r.bottom, r.width, r.height].map(Math.round))(toast.getBoundingClientRect()),
    closeRight: Math.round(toast.querySelector('button').getBoundingClientRect().right),
  }))`)
  // The pointer is kept off them.
  page.sendInputEvent({ type: 'mouseMove', x: 300, y: 300 })
  const working = (await agent('', 'POST', { prompt: '合成请求' })).request
  const seen = report.requests = { waiting: await until(toasts, list => list.length === 1, '提示等待 Agent') }
  await agent('/claim', 'POST', { claimBy: 'host-check', requestId: working.id })
  seen.working = await until(toasts, list => list[0]?.words[0] === 'Agent 正在制作', '提示正在制作')
  const shown = Date.now()
  await it.steady(toasts, '正在制作的提示停稳')
  await it.picture('request-working')
  seen.looks = await run(looks)
  await until(toasts, list => list.length === 0, '正在制作的提示自己收走', 10000)
  report.shownFor = Date.now() - shown
  const failing = (await agent('', 'POST', { prompt: '合成请求二' })).request
  await until(toasts, list => list.length === 1, '第二个请求等待 Agent')
  await agent('/claim', 'POST', { claimBy: 'host-check', requestId: failing.id })
  await agent(`/${failing.id}`, 'PUT', { claimBy: 'host-check', status: 'failed', message: '合成失败原因。' })
  seen.failed = await until(toasts, list => list[0]?.words[0] === '画板任务未完成', '提示没有完成')
  await it.steady(toasts, '没有完成的提示停稳')
  await it.picture('request-failed')
  press(await centre(`${PARTS}close`))
  seen.closed = await until(toasts, list => list.length === 0, '按「关闭」收走')
  assertRequests(report)
}

// #399: what became of the board's requests to the Agent, where the old app shows it (right edge
// 8 from the window's, bottom 64 from its bottom) and in its words. One not kept open goes 4 s
// after it is shown; a failure stays until 「关闭」, which keeps to the right edge however short
// the words. The list is read out at once whenever a notice comes or changes. The waiting one is
// still sliding in when first seen, so only its words count. Boxes are right, bottom, width and
// height; the width follows the machine's fonts, so it is held to the old app's on this machine (within 2 pixels; on the
// Mac only, see `upright`).
function assertRequests({ requests: { looks: notice, ...requests }, shownFor }) {
  const [waiting] = requests.waiting
  const edges = ({ box: [right, bottom, , height], ...rest }) => ({ ...rest, box: [right, bottom, height] })
  const waits = '请求已保存在本对话。从 REX 中让 Agent 重新连接这个画板，即可继续处理。'
  assert.deepEqual([waiting.words, waiting.live], [['等待 Agent 连接', waits], 'assertive'])
  assert.deepEqual(requests.working.map(edges), [
    { words: ['Agent 正在制作', '可继续编辑画板，结果会回到本对话。'], live: 'assertive', box: [1192, 736, 65], closeRight: 1192 },
  ])
  if (widths) assert.deepEqual(unlike(requests.working[0].box[2], old.requestLooks.toast[0][2], '宽'), [], '和旧版一样宽')
  assert.deepEqual(requests.failed.map(edges), [
    { words: ['画板任务未完成', '合成失败原因。'], live: 'assertive', box: [1192, 736, 65], closeRight: 1192 },
  ])
  assert.ok(requests.failed[0].box[2] < requests.working[0].box[2], '字少的窄')
  assert.deepEqual(requests.closed, [])
  // It looks as the old app's: the same places for its words and 「关闭」, type, colours and shadow. Two
  // values are meant to differ. The description's line is a whole 17px, not 16.8px, since the system's
  // WebKit drops a line height's fraction and three lines came out 2px short (#778). And the Mac's asks
  // no optimizeLegibility of the words, which there only gives the interface's Chinese face its own
  // tracking (new-editor.css, #708); Linux's reads as the old one.
  const { title, description, close } = old.requestLooks
  assert.ok(description[1].includes('| 16.8px |'), '旧版读数里提示正文的行高不是 16.8px，上面那条有意差别要重看')
  assert.ok([title[1], description[1], close[2]].every(type => type.endsWith('| optimizelegibility')),
    '旧版读数里提示的字不是 optimizelegibility，上面那条有意差别要重看')
  const untracked = type => widths ? type.replace(/optimizelegibility$/, 'auto') : type
  const oldNotice = {
    ...old.requestLooks, title: [title[0], untracked(title[1])], close: [close[0], close[1], untracked(close[2])],
    description: [description[0], untracked(description[1]).replace('| 16.8px |', '| 17px |')],
  }
  assert.deepEqual(unlike(upright(notice), upright(oldNotice)), [], '和旧版的提示一样')
  assert.ok(shownFor >= 3800 && shownFor <= 4600, `提示停了 ${shownFor} 毫秒`)
}
