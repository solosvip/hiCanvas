import { EXTERNAL_CLIPBOARD_LIMITS as limits } from '../../engine/index.js'
import { normalizeHttpUrl } from '../../model/index.js'
import { readTextHtml } from '../../renderer/index.js'
import { appError, appFault } from '../app-language.js'

const htmlNamespace = 'http://www.w3.org/1999/xhtml'
const discard = new Set(['script', 'style', 'base', 'meta', 'link', 'title', 'img', 'iframe', 'object', 'embed', 'audio', 'video', 'canvas', 'template', 'noscript', 'input', 'textarea', 'select', 'button'])

// One link and nothing else is the address itself, as the old editor took it
// (2026-11-30); a link inside a paragraph is text.
function loneLink(root) {
  const nodes = [...root.childNodes].filter(node => node.nodeType === 1 || node.nodeType === 3 && node.data.trim())
  return nodes.length === 1 && nodes[0].localName === 'a' ? normalizeHttpUrl(nodes[0].getAttribute('href')) : null
}

// Returns { url } or { richText }; both empty when there are no letters.
export function parseClipboardHtml(html, document) {
  if (!document?.implementation?.createHTMLDocument) throw appFault('html-sanitizer', 'Pasting HTML needs the browser to sanitize it.')
  // A template owned by a document WITHOUT a browsing context. No original
  // node or string is ever appended to the live page; only data leaves it.
  const inert = document.implementation.createHTMLDocument('')
  if (inert.defaultView) throw appFault('html-sanitizer-context', 'The sanitizing document must have no browsing context.')
  const template = inert.createElement('template')
  template.innerHTML = html
  const stack = [[template.content, 0]], unwanted = []
  let nodes = 0
  while (stack.length) {
    const [node, depth] = stack.pop()
    if (++nodes > limits.htmlNodes || depth > limits.depth) throw appError('htmlTooDeep')
    if (node.nodeType === 1 && node.hasAttribute('data-tldraw')) throw appError('oldTldrawFormat')
    if (node.nodeType === 1 && (node.namespaceURI !== htmlNamespace || discard.has(node.localName))) unwanted.push(node)
    for (const child of node.childNodes) stack.push([child, depth + 1])
    if (node.nodeType === 1 && node.localName === 'template') stack.push([node.content, depth + 1])
    if (stack.length + nodes > limits.htmlNodes) throw appError('htmlTooLarge')
  }
  for (const node of unwanted) node.remove()
  const url = loneLink(template.content)
  if (url) return { url }
  return template.content.textContent.trim() ? { richText: readTextHtml(template.content) } : {}
}
