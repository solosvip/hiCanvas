import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { homedir } from 'node:os'
import { resolve } from 'node:path'

import { findRexBinary } from './rex-binary.mjs'
import { serviceFailure, serviceSaid } from './words.mjs'
import { agentRequestPrompt } from './fixed-words.mjs'
const run = promisify(execFile)
const agentNames = /(?:^|[/\\._-])(codex|claude|opencode|gemini|qwen|aider|goose|pi)(?:$|[/\\._-])/i
export function rexReceiver(env = process.env) {
  if (env.NODE_TEST_CONTEXT || !env.REX_SESSION || !env.REX_BLOCK) return null
  return { kind: 'rex', sessionId: env.REX_SESSION, blockId: env.REX_BLOCK, server: env.REX_SERVER || '', binary: env.REX_BIN_DIR ? `${env.REX_BIN_DIR}/rex` : 'rex' }
}
export async function callRex(receiver, method, args) {
  const { stdout } = await run(await findRexBinary(), ['--autostart=false', ...(receiver.server ? ['-S', receiver.server] : []), 'api', 'call', method, JSON.stringify({ session_id: receiver.sessionId, block_id: receiver.blockId, args })], { timeout: 10000, maxBuffer: 256 * 1024 })
  return JSON.parse(stdout)
}
export async function prepareRexReceiver(receiver, invoke = callRex) {
  if (!receiver) return null
  if (receiver.kind !== 'rex' || !/^session:[\w-]+$/.test(receiver.sessionId) || !/^block:[\w-]+$/.test(receiver.blockId)) {
    throw serviceFailure('agent.receiverInvalid')
  }
  if (receiver.server) {
    let url
    try { url = new URL(receiver.server) } catch { throw serviceFailure('agent.socketLocal') }
    if (url.protocol !== 'unix:' || !resolve(decodeURIComponent(url.pathname)).startsWith(`${homedir()}/`)) throw serviceFailure('agent.socketOwn')
  }
  const process = await invoke(receiver, 'com.superlogical.terminal.process', {})
  const foreground = process.foreground
  if (!foreground || ![foreground.name, foreground.path, foreground.script].some(s => typeof s === 'string' && agentNames.test(s))) {
    throw serviceFailure('agent.noAgent')
  }
  if (!Number.isInteger(foreground.pid) || foreground.pid <= 0) throw serviceFailure('agent.processUnknown')
  return { kind: 'rex', sessionId: receiver.sessionId, blockId: receiver.blockId, server: receiver.server || '', pid: foreground.pid }
}
export async function deliverRexRequest(receiver, conversationId, requestId, invoke = callRex) {
  if (!receiver) return { status: 'waiting', ...serviceSaid('agent.waiting') }
  const process = await invoke(receiver, 'com.superlogical.terminal.process', {})
  if (process.foreground?.pid !== receiver.pid) throw serviceFailure('agent.agentChanged')
  // 只发送服务生成的 ID 与固定提示；不把用户提示词当作终端按键输入。
  const text = agentRequestPrompt(conversationId, requestId)
  await invoke(receiver, 'com.superlogical.terminal.write', { data: `\u001b[200~${text}\u001b[201~\r` })
  return { status: 'delivered', ...serviceSaid('agent.delivered') }
}
