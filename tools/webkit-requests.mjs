// Which requests of a check's page WebKit stops to ask about (#918). Playwright has it hold every one as soon as a check looks
// at one address, and keep nothing of what it has read: each opening of a page then asked the check some fifty times whether
// the page's own service may answer, and read four million characters of script over again. Here it holds only what goes
// elsewhere, and the rest is as in any browser.
import { pageInside } from './webkit-page.mjs'

const everything = { url: '.*', stage: 'request', isRegex: true }

// Puts to `decide` (as Playwright's context.route does) every request of `opened`, a page of webkit-page.mjs, whose address
// does not begin as `inside` says, the source of a regular expression. The others go without asking, until the check routes
// something itself: that may be one of them, so from then on every one is held, as Playwright has it.
export async function askOutside({ context, playwright: page }, inside, decide) {
  const { delegate } = pageInside(page), own = new RegExp(`^(?:${inside})`), told = new WeakSet()
  if (['_initializeSession', '_onRequestWillBeSent', '_onRequest'].some(name => typeof delegate[name] !== 'function')) {
    throw new Error('playwright-core 的内部写法变了：照新版改 tools/webkit-requests.mjs。')
  }
  let all = false
  const instead = {
    'Network.addInterception': given => ({ ...given, url: `^(?!${inside})` }),
    'Network.setResourceCachingDisabled': () => ({ disabled: false }),
  }
  // Every process the page goes through has a session of its own, told the same as it begins.
  const heed = session => {
    if (told.has(session)) return
    told.add(session)
    const send = session.send.bind(session)
    session.send = (method, params) => send(method, all ? params : instead[method]?.(params) ?? params)
  }
  const { _initializeSession: begin, _onRequestWillBeSent: announce } = delegate
  heed(delegate._session)
  delegate._initializeSession = (session, ...given) => {
    heed(session)
    return begin.call(delegate, session, ...given)
  }
  // One that is not held is announced as it is sent, as on a page where none is: Playwright would wait to hear that it is.
  // What is no request at all (a picture written into its address) it passes over by itself.
  delegate._onRequestWillBeSent = (session, event) => {
    const { redirectResponse, request: { url } } = event
    if (all || redirectResponse || /^(?:data|about):/.test(url) || !own.test(url)) return announce.call(delegate, session, event)
    return delegate._onRequest(session, event, false)
  }
  await context.route(() => true, decide)
  // Said once, though two should ask at the same moment: WebKit takes a second time for a mistake.
  let holding = null
  const holdAll = () => holding ??= (async () => {
    all = true
    await delegate._session.send('Network.setResourceCachingDisabled', { disabled: true })
    await delegate._session.send('Network.addInterception', everything)
  })()
  for (const whose of [context, page]) {
    const { route } = whose
    whose.route = async (...given) => {
      await holdAll()
      return route.apply(whose, given)
    }
  }
}
