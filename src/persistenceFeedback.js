import { appWords, describe } from './app-language.js'

// 普通浏览器没有宿主替用户提示本机服务断开；失败状态持续到真正保存成功。
// The notice's words are in the 界面语言 `language()` (the new editor's, #540; the old app keeps
// 简体中文); `relabel()` says them again once it changes. A reason is words, or an error said in it.
export function createPersistenceFeedback(container, retry, hasUnsavedChanges, { language = () => 'zh-cn' } = {}) {
  const document = container.ownerDocument
  const failures = new Set()
  const reasons = new Map()
  let disposed = false
  const notice = document.createElement('div')
  notice.className = 'hicanvas-save-feedback'
  notice.setAttribute('role', 'alert')
  notice.setAttribute('data-hicanvas-save-error', '')
  const message = document.createElement('span')
  const button = document.createElement('button')
  button.type = 'button'
  button.addEventListener('click', retry)
  notice.append(message, button)
  function update() {
    if (failures.size === 0) { notice.remove(); return }
    const words = appWords(language()).saves
    const why = [...reasons.values()].map(reason => describe(reason, language())).filter(Boolean)
    message.textContent = words.unsaved([...failures].map(key => words.kinds[key]), why)
    button.textContent = words.retry
    if (!notice.isConnected) container.append(notice)
  }
  function beforeUnload(event) {
    if (hasUnsavedChanges()) {
      event.preventDefault()
      event.returnValue = ''
    }
  }
  document.defaultView.addEventListener('beforeunload', beforeUnload)
  return {
    relabel: update,
    failed(kind, reason) {
      if (disposed) return
      failures.add(kind)
      reasons.set(kind, reason)
      update()
    },
    saved(kind) {
      if (disposed) return
      failures.delete(kind)
      reasons.delete(kind)
      update()
    },
    dispose() {
      disposed = true
      notice.remove()
      button.removeEventListener('click', retry)
      document.defaultView.removeEventListener('beforeunload', beforeUnload)
    }
  }
}
