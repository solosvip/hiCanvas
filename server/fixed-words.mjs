// The service's words that are not said to a person in the 界面语言 (spec #536), so they stay in
// 简体中文 whatever language a request reads (tools/check-language.mjs lists this file among its
// exceptions): what it tells an AI, and a name it writes into a board's data.

// What the image model is told besides the prompt when a picture has an aspect ratio.
export const aspectRatioPrompt = ratio => `\n输出画面比例：${ratio}。每次只生成一张独立图片。`

// What is typed into the Agent's terminal to hand it a board's request (rex-delivery.mjs): only the
// ids the service made and fixed words, never what the person wrote.
export const agentRequestPrompt = (conversationId, requestId) => `[hiCanvas 画板请求] 请调用 hiCanvas MCP 的 get_canvas_requests，`
  + `conversationId="${conversationId}"，requestId="${requestId}"，读取用户在画板中提交的任务并执行；`
  + '按请求里的目标框写回结果，最后调用 complete_canvas_request。复用当前对话，不新建画板。'

// The name of the one inner page every new board is made with, as the old app names its first page.
export const internalPageName = '第 1 页'
