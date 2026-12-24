// What in a page is drawn in a layer of its own whatever is done, of which one is enough for the whole page to be
// (./sharp.js says why that matters), and what scrolls in it. Looked for where the page's rules or an element's own
// style attribute say something of the kind (SUSPECT), and not all over the page. What is fixed or sticks is written
// another way (./scrolling.js), but not what is before or after an element's content: where that is cannot be seen.
import { SUSPECT } from './page-rules.js'

export const PSEUDOS = ['', '::before', '::after']
// Those a selector is about: elements, and what is before or after their content.
export function matchedBy(document, selector) {
  const pseudos = PSEUDOS.filter(pseudo => !pseudo || selector.includes(pseudo.slice(1)))
  return [...document.querySelectorAll(selector.replace(/::?(?:before|after)\b/g, '') || '*')].map(element => ({ element, pseudos }))
}
// Each the page's rules, or its own style attribute, say something of the kind about.
export function* suspected(document, suspects) {
  for (const selector of ['textarea', '[style]', 'dialog[open]', '[popover]', ...suspects]) {
    for (const found of matchedBy(document, selector)) {
      if (selector !== '[style]' || SUSPECT.test(found.element.getAttribute('style'))) yield found
    }
  }
}
// Whether what this box says of overflow is said of the window, and not of itself.
export function ofViewport(host, element) {
  const { document } = host, root = document.documentElement
  return element === root || element === document.body && host.getComputedStyle(root).overflow === 'visible'
}
// The engine draws a canvas smaller than this with what is around it.
const SMALL_CANVAS = 50 * 100

export function createLayerNeeds(host) {
  const { document } = host
  const styleOf = (element, pseudo) => host.getComputedStyle(element, pseudo || null)
  function deep(element, pseudo) {
    const style = styleOf(element, pseudo)
    if (style.display === 'none') return false
    if ((style.backdropFilter || style.webkitBackdropFilter || 'none') !== 'none') return true
    return !new host.DOMMatrix(style.transform).is2D || Boolean(pseudo) && style.visibility !== 'hidden' && /fixed|sticky/.test(style.position)
  }
  function scrolls(element) {
    const { overflowX, overflowY } = styleOf(element)
    return /auto|scroll/.test(overflowX + overflowY) && !ofViewport(host, element)
      && (element.scrollHeight > element.clientHeight || element.scrollWidth > element.clientWidth)
  }
  // A scroll bar with a place of its own: without it what is beside it would be laid out anew.
  function barred(element) {
    const style = styleOf(element), edges = (one, other) => parseFloat(style[`border${one}Width`]) + parseFloat(style[`border${other}Width`])
    return element.offsetWidth - element.clientWidth - edges('Left', 'Right') >= 1
      || element.offsetHeight - element.clientHeight - edges('Top', 'Bottom') >= 1
  }
  const pictured = element => {
    const { width, height } = element.getBoundingClientRect()
    return width > 0 && height > 0 && (element.localName === 'video' || element.width * element.height >= SMALL_CANVAS)
  }
  // The elements that scroll and need no layer when they are held; null where something needs one all the same.
  return function scrollersIn(suspects) {
    if ([...document.querySelectorAll('*')].some(element => element.shadowRoot)) return null
    if ([...document.querySelectorAll('video, canvas')].some(pictured)) return null
    const scrollers = new Set()
    for (const { element, pseudos } of suspected(document, suspects)) {
      if (pseudos.some(pseudo => deep(element, pseudo))) return null
      if (scrolls(element)) scrollers.add(element)
    }
    return [...scrollers].some(barred) ? null : [...scrollers]
  }
}
