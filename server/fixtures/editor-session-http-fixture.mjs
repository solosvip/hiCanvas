import { createCanvasChannel } from '../../src/new-editor/channel.js'

// 测试宿主适配器：用正式应用的读写通道（src/new-editor/channel.js），只连接隔离测试创建的本机服务，
// 失败的标法和正式应用一样（#405）。另记下每次提交，`ready` 在事件流接上时兑现。
export function httpSessionTransport(base, conversationId) {
  const query = `?conversation=${encodeURIComponent(conversationId)}`
  let readyResolve, readyReject
  const ready = new Promise((resolve, reject) => { readyResolve = resolve; readyReject = reject })
  const commits = []
  const channel = createCanvasChannel({
    url: path => base + path + query, EventSource: streamEvents(() => readyResolve(), error => readyReject(error)), onDeleted() {},
  })
  return {
    ...channel, ready, commits,
    commit(request) {
      commits.push({ expectedRevision: request.expectedRevision, commands: structuredClone(request.commands), actor: request.actor })
      return channel.commit(request)
    },
  }
}

// Node 没有 EventSource：用 fetch 读事件流，够通道用的那几样——按名字分发事件、断了报 error、close()。
function streamEvents(onConnected, onFailed) {
  return class {
    #listeners = new Map()
    #controller = new AbortController()
    constructor(url) {
      void this.#read(url).catch(error => {
        if (this.#controller.signal.aborted) return
        onFailed(error)
        this.#emit('error')
      })
    }
    addEventListener(type, listener) {
      if (!this.#listeners.has(type)) this.#listeners.set(type, new Set())
      this.#listeners.get(type).add(listener)
    }
    removeEventListener(type, listener) { this.#listeners.get(type)?.delete(listener) }
    close() { this.#controller.abort() }
    #emit(type, data) { for (const listener of this.#listeners.get(type) ?? []) listener({ type, data }) }
    async #read(url) {
      const response = await fetch(url, { signal: this.#controller.signal })
      if (!response.ok) throw new Error(`订阅失败：${response.status}`)
      const reader = response.body.getReader(), decoder = new TextDecoder()
      let pending = ''
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        pending += decoder.decode(value, { stream: true })
        let end
        while ((end = pending.indexOf('\n\n')) !== -1) {
          const frame = pending.slice(0, end), type = frame.match(/^event: (.*)$/m)?.[1], data = frame.match(/^data: (.*)$/m)?.[1]
          pending = pending.slice(end + 2)
          if (type === 'canvas-changed' && JSON.parse(data).connected) onConnected()
          if (type) this.#emit(type, data)
        }
      }
    }
  }
}
