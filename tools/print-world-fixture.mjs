// A page with only the few DOM members the print port uses (#212, #531), shared by its tests and
// the host's. Real layout and sandbox are covered by print-check.mjs in WebKit (#622), paging by the
// shell check on the real shell (#644).
export function printWorld({ decode = async () => {}, load = true } = {}) {
  const log = [], frames = [], urls = new Map(); let next = 0
  const element = tag => {
    const attributes = {}, listeners = new Map()
    return { tag, attributes, style: {}, children: [], parent: null,
      setAttribute(name, value) { attributes[name] = String(value) },
      append(child) { child.parent = this; this.children.push(child) },
      addEventListener(type, listener) { listeners.set(type, [...listeners.get(type) || [], listener]) },
      removeEventListener(type, listener) { listeners.set(type, (listeners.get(type) || []).filter(value => value !== listener)) },
      emit(type) { for (const listener of listeners.get(type) || []) listener({ type }) },
      remove() { this.parent && (this.parent.children = this.parent.children.filter(child => child !== this)); this.parent = null } }
  }
  const body = element('body')
  body.append = child => {
    child.parent = body; body.children.push(child); log.push('append')
    const main = element('main'), inner = {
      title: '',
      querySelector: selector => selector === 'main' ? main : null,
      createElement: tag => Object.assign(element(tag), tag === 'img' && { decode }),
    }
    child.contentDocument = inner
    child.contentWindow = Object.assign(element('window'), { print: () => log.push('print') })
    frames.push({ frame: child, main, inner })
    if (load) queueMicrotask(() => child.emit('load'))
  }
  const URL = {
    createObjectURL: blob => { const url = `blob:synthetic-${++next}`; urls.set(url, blob); return url },
    revokeObjectURL: url => { urls.delete(url); log.push('revoke') },
  }
  const document = { title: '合成画板', body, createElement: element, defaultView: { Blob, URL } }
  return { document, body, frames, log, urls }
}
