import { requestLanguage } from './words.mjs'

// The 界面语言 the page last told the local service (#573, spec #536): what AI's boards and image
// frames are named in when it asks through MCP without naming them. MCP says no language, and what
// it reads (answers, refusals, tool descriptions) stays 简体中文; only these default names follow the
// page. The page says its language on every request (src/service-language.js); the old editor never
// does and keeps its 简体中文 names. Kept in this process only, one per workspace (the image and the
// canvas routes share it): not in a board, not in connection.json; a fresh start names in 简体中文
// until the page speaks.
const heardByWorkspace = new WeakMap()

export function pageLanguageOf(workspace) {
  if (!heardByWorkspace.has(workspace)) heardByWorkspace.set(workspace, createPageLanguage())
  return heardByWorkspace.get(workspace)
}

function createPageLanguage() {
  let heard = null
  const said = req => String(req?.headers?.['x-hicanvas-language'] ?? '').trim().toLowerCase()
  return {
    // Remembers what a request says, when it says one of the two.
    hear(req) {
      if (['en', 'zh-cn'].includes(said(req))) heard = said(req)
    },
    // The page's last, for what it is shown (#774: a generated page is given this one's ways).
    last: () => heard || 'zh-cn',
    // The language a request's default names are in: its own when it says one; MCP's, the page's last.
    namesFor(req) {
      if (said(req)) return requestLanguage(req)
      return String(req?.headers?.['x-hicanvas-actor'] ?? '').startsWith('mcp:') && heard ? heard : 'zh-cn'
    },
  }
}
