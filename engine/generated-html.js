// A web page, slide or film hiCanvas made itself, kept in an embed: marked so, or a saved form
// of one (an HTML data URL, or an .html file among the board's assets, also behind the old
// virtual origin http://cowart.local). Arbitrary online embeds are not.
const PAGE_DATA_URL = /^data:text\/html(?:;[^,]*)?,/i
const localHtml = path => /^\/(?:c\/[^/]+\/)?(?:page-assets|assets)\//.test(path) && /\.html?(?:$|[?#])/i.test(path)

export function isGeneratedHtmlEmbed(shape) {
  if (shape?.type !== 'embed') return false
  if (shape.meta?.cowartHtmlDraft === true) return true
  const url = shape.props?.url
  if (typeof url !== 'string') return false
  if (PAGE_DATA_URL.test(url) || localHtml(url)) return true
  try {
    const parsed = new URL(url)
    return parsed.origin === 'http://cowart.local' && localHtml(parsed.pathname + parsed.search + parsed.hash)
  } catch { return false }
}
