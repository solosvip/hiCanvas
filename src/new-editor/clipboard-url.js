import { normalizeHttpUrl } from '../../model/index.js'
import { EXTERNAL_CLIPBOARD_LIMITS as limits } from '../../engine/index.js'
import { appError, appFault } from '../app-language.js'

function iframeUrl(html, document) {
  if (!document?.implementation?.createHTMLDocument) throw appFault('iframe-parser', 'Pasting an iframe needs the browser to parse it inertly.')
  const inert = document.implementation.createHTMLDocument('')
  if (inert.defaultView) throw appFault('iframe-parser-context', 'The parsing document must have no browsing context.')
  const template = inert.createElement('template')
  template.innerHTML = html
  const stack = [[template.content, 0]]
  let count = 0
  while (stack.length) {
    const [node, depth] = stack.pop()
    if (++count > limits.htmlNodes || depth > limits.depth) throw appError('iframeTooLarge')
    for (const child of node.childNodes) stack.push([child, depth + 1])
    if (node.nodeType === 1 && node.localName === 'template') stack.push([node.content, depth + 1])
    if (stack.length + count > limits.htmlNodes) throw appError('iframeTooLarge')
  }
  const nodes = [...template.content.childNodes].filter(node => node.nodeType !== 8 && !(node.nodeType === 3 && !node.data.trim()))
  const frame = nodes[0]
  const alone = nodes.length === 1 && frame?.nodeType === 1 && frame.localName === 'iframe' && frame.namespaceURI === 'http://www.w3.org/1999/xhtml'
  if (!alone || frame.textContent.trim()) throw appError('iframeAlone')
  // The inert source is never appended to a live document. No attribute other
  // than src leaves this parser: input sizes/permissions/srcdoc are discarded.
  const url = normalizeHttpUrl(frame.getAttribute('src'))
  if (!url) throw appError('iframeAddress')
  return { type: 'url', url, source: 'iframe' }
}

export function parseClipboardUrl({ 'text/plain': plain = '', 'text/html': html = '' }, { document } = {}) {
  const markup = html || plain
  if (/<iframe[\s/>]/i.test(markup)) return iframeUrl(markup, document)
  if (!/^https?:\/\/\S+$/i.test(plain.trim())) return null
  const url = normalizeHttpUrl(plain)
  if (!url) throw appError('badAddress')
  return { type: 'url', url, source: 'url' }
}
