import { EMBED_SERVICES, getEmbedService } from '../../model/index.js'
import { matchesCanvasShortcut } from './shortcuts.js'

// What a screen reader is told of the selection (I07, I08), as the old one tells it on 2026-12-06 (seen on
// a synthetic board, #498). Nothing until something is chosen; then, each time the selection changes to
// something, `sync` gives a new announcement:
// - several chosen: `{ count }`;
// - one: `{ count: 1, kind, label, position, total }`. `kind` is the record's type, a geo's form in its
//   place ('rectangle', 'cloud'); `label` its own words: its text (a paragraph a line), a frame's name, a
//   picture's or video's alt text, a bookmark's title or else its address, an embed's service or else its
//   address; `position` and `total` where it stands among the objects Tab goes through (the page's, or
//   those of the group it is in), or null when it is not one of them.
// Moving it, changing its words or clearing the selection says nothing: the last announcement stays.
// ⌥R says it again while something is chosen: `repeats` counts how often, for the interface to say it
// anew. The words are the interface's.
// On purpose unlike the old one: a web page's or film's address (its whole page, written out) is not
// its label; an object outside what Tab goes through (in a frame) has no position, where the old one
// says 0; and one just drawn is told once, with its place, where the old one first says only its kind.
const blocks = new Set(['paragraph', 'heading', 'bulletList', 'orderedList', 'listItem', 'codeBlock', 'blockquote'])
// The words of rich text: text as written; a line break, or each block after the first, starts a new line.
function words(node) {
  if (node.type === 'text') return node.text || ''
  if (node.type === 'hardBreak') return '\n'
  const content = node.content || []
  return content.map(words).join(content.some(child => blocks.has(child.type)) ? '\n' : '')
}

export function createAnnouncements({ session, targets, read, change }) {
  let repeats = 0
  function label(record) {
    const { type, props = {} } = record
    if (props.richText) return words(props.richText)
    if (type === 'frame') return props.name || ''
    if (type === 'image' || type === 'video') return props.altText || ''
    if (type === 'bookmark') return session.store.get(props.assetId)?.props?.title || props.url || ''
    if (type !== 'embed' || !props.url || props.url.startsWith('data:')) return ''
    const service = getEmbedService(props.url)
    return EMBED_SERVICES.find(entry => entry.id === service?.id)?.name || props.url
  }
  function describe({ selectedIds: ids, focusedGroupId }) {
    if (ids.length > 1) return { count: ids.length }
    const record = session.store.get(ids[0]), order = targets.readingOrder(targets.validScope(focusedGroupId)), at = order.indexOf(ids[0])
    return {
      count: 1, kind: record.type === 'geo' ? record.props.geo : record.type, label: label(record),
      position: at < 0 ? null : at + 1, total: at < 0 ? null : order.length,
    }
  }
  return {
    // The announcement the state should carry after a change: a new one when the selection is now
    // something else, otherwise the one it has (the last one, or ⌥R's).
    sync(next, previous) {
      if (next.selectedIds === previous.selectedIds || !next.selectedIds.length) return next.announcement ?? null
      return Object.freeze({ ...describe(next), repeats })
    },
    // ⌥R, while something is chosen.
    handle(input) {
      if (!matchesCanvasShortcut('announce-repeat', input) || !read().announcement || !read().selectedIds.length) return false
      change({ announcement: Object.freeze({ ...read().announcement, repeats: ++repeats }) })
      return true
    },
  }
}
