// Where each element of a generated page is written in its author's file, so that 编辑文本 puts a changed word back there
// and nowhere else (#876, page-words.js). A page that is shown has it on every tag; a first script takes it down and off
// again before any of the page's own runs (the browser lets observers look before each script), so the page never meets
// it, and a copy its scripts make has none: what has no place, the page made itself.
export const PLACE = 'data-hicanvas-at'
export const PLACES = 'hicanvas-places'

// `at`: where each element is written; of two said to be in one place, only the first is. `rewritten`: those whose own
// words the page's scripts have taken out, even to put the same ones back.
export const PLACES_SCRIPT = `<script>{
const at=new WeakMap,rewritten=new WeakSet,taken=new Set
const take=records=>{for(const {target,addedNodes,removedNodes} of records){
for(const node of addedNodes)if(node.nodeType===1&&node.hasAttribute('${PLACE}')){const place=+node.getAttribute('${PLACE}')
if(!taken.has(place)){taken.add(place);at.set(node,place)}node.removeAttribute('${PLACE}')}
for(const node of removedNodes)if(node.nodeType===3&&node.data.trim())rewritten.add(target)}}
const observer=new MutationObserver(take)
observer.observe(document,{childList:true,subtree:true})
document[Symbol.for('${PLACES}')]={at,rewritten,stop(){take(observer.takeRecords());observer.disconnect()}}
document.currentScript.remove()
}</script>`

// A comment, a tag's beginning, or anything else in angle brackets, as HTML reads them.
const MARKUP = /<(?:!--(?:-?>|[^]*?(?:--!?>|$))|!\[CDATA\[[^]*?(?:\]\]>|$)|(\/?)([a-z][^\s/>]*)|[!?/][^>]*>?)/gi
const ATTRIBUTE = /[\s/]+|(?:=|[^\s/>=])[^\s/>=]*(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>][^\s>]*)?)?/y
// What is in these is no markup while a page's scripts run.
const RAW = new Set(['script', 'style', 'textarea', 'title', 'xmp', 'iframe', 'noembed', 'noframes', 'noscript', 'plaintext'])
// The browser has made these before their tags are read; a template keeps what is in it to itself.
const PLACELESS = new Set(['html', 'head', 'body', 'frameset', 'template'])

function tagEnd(source, at) {
  while (at < source.length && source[at] !== '>') {
    ATTRIBUTE.lastIndex = at
    ATTRIBUTE.test(source)
    at = Math.max(ATTRIBUTE.lastIndex, at + 1)
  }
  return Math.min(at + 1, source.length)
}

// Every piece of markup from its start to its end, one of RAW with all that is in it; `named`, where a start tag's name
// ends, when its element can have a place.
function* markup(source) {
  let foreign = 0, templates = 0
  const find = new RegExp(MARKUP)
  for (let found; (found = find.exec(source));) {
    const start = found.index, name = found[2]?.toLowerCase(), named = find.lastIndex
    let end = named
    if (name) {
      end = tagEnd(source, named)
      const alone = source[end - 2] === '/', step = found[1] ? -1 : 1
      if (name === 'template') templates = Math.max(0, templates + step)
      if (['svg', 'math'].includes(name) && !alone) foreign = Math.max(0, foreign + step)
      if (!found[1] && RAW.has(name) && !(foreign && alone)) {
        const close = new RegExp(`</${name}(?=[\\s/>])`, 'gi')
        close.lastIndex = end
        end = name !== 'plaintext' && close.test(source) ? tagEnd(source, close.lastIndex) : source.length
      }
    }
    yield { start, end, named: name && !found[1] && !templates && !PLACELESS.has(name) ? named : 0 }
    find.lastIndex = end
  }
}

// The page with its places written in, without quotes, so as not to end one should a tag stand in a script's string.
// `edge` is put in where each piece of markup starts and where it ends, and at the end of the page.
export function placed(source, edge = () => '') {
  let out = '', at = 0
  for (const { start, end, named } of markup(source)) {
    out += source.slice(at, start) + edge(start) + source.slice(start, named || start) + (named ? ` ${PLACE}=${start} ` : '')
      + source.slice(named || start, end) + edge(end)
    at = end
  }
  return out + source.slice(at) + edge(source.length)
}
