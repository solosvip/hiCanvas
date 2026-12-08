// The 界面语言 the local service is asked to answer in (#544, spec #536): what it says when it turns
// a request down, and the name it gives the first board. Only the new editor's page asks: it says
// where it opens (ConversationApp.jsx) and follows a change (mount.js). The old editor never does,
// nor MCP, so they are answered in 简体中文 as they always were. Every request to the service from
// the page carries it (local-service.js, the new editor's channel and uploads).
// Not the one current language ADR 0023 turned down: that was for code that serves requests in
// several languages at once (the service, the editing layer in it). A page has one 界面语言, and
// nothing in the service reads this; each request says its own.
let asked = null

export function askServiceIn(language) {
  asked = language === 'en' || language === 'zh-cn' ? language : null
}

// The header that says it, none while nothing asks.
export const serviceLanguageHeader = () => asked ? { 'x-hicanvas-language': asked } : {}
