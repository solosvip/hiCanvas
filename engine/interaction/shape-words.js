import { EMBED_SERVICES, getEmbedService } from '../../model/index.js'

const blocks = new Set(['paragraph', 'heading', 'bulletList', 'orderedList', 'listItem', 'codeBlock', 'blockquote'])
// The words of rich text: text as written; a line break, or each block after the first, starts a new line.
export function richTextWords(node) {
  if (node.type === 'text') return node.text || ''
  if (node.type === 'hardBreak') return '\n'
  const content = node.content || []
  return content.map(richTextWords).join(content.some(child => blocks.has(child.type)) ? '\n' : '')
}

// What a bookmark or an embed says of itself: the page's title or else its address, the service it is
// from or else its address; nothing for a page written out in its address. `null` for any other shape.
export function linkedWords({ type, props = {} }, asset) {
  if (type === 'bookmark') return asset?.props?.title || props.url || ''
  if (type !== 'embed') return null
  if (!props.url || props.url.startsWith('data:')) return ''
  const service = getEmbedService(props.url)
  return EMBED_SERVICES.find(entry => entry.id === service?.id)?.name || props.url
}
