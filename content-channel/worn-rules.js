// Rules for single elements of a page, in a sheet of ours (./sharp.js): an element wears its own by a mark on it, and the
// page's style attributes stay the page's. An element, or what is before or after its content, is known by a key.
const MARK = 'data-hicanvas-flat'

// `changed()`: the sheet says something else. `mark`: the attribute of those who wear of this sheet.
export function createWardrobe(document, sheet, changed, mark = MARK) {
  const known = new WeakMap(), worn = new Map()
  let count = 0, dressed = ''
  const numberOf = element => known.get(element) ?? known.set(element, ++count).get(element)
  const written = () => [...worn.values()].map(({ element, pseudo, css }) => `[${mark}="${numberOf(element)}"]${pseudo}{${css}}`).join('\n')
  return {
    // By key: `element`, `pseudo` and the `css` it is to wear.
    worn,
    keyOf: (element, pseudo) => `${numberOf(element)}${pseudo}`,
    wear(key, element, pseudo, css) {
      worn.set(key, { element, pseudo, css })
      element.setAttribute(mark, numberOf(element))
    },
    takeOff(key) {
      const { element } = worn.get(key) ?? {}
      worn.delete(key)
      if (element && ![...worn.values()].some(one => one.element === element)) element.removeAttribute(mark)
    },
    // Has the sheet say what is worn now, and the page go by it.
    dress() {
      const text = written()
      if (text !== dressed) { sheet.replaceSync(dressed = text); changed() }
      if (!document.adoptedStyleSheets.includes(sheet)) document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]
    },
    // Leaves in the sheet the rules that nobody wears any more.
    leave() { dressed = written() },
    // As the page has it: for as long as `run` takes, nothing of this sheet is worn.
    aside(run) {
      const elements = new Set([...worn.values()].map(({ element }) => element))
      for (const element of elements) element.removeAttribute(mark)
      try { return run() } finally { for (const element of elements) element.setAttribute(mark, numberOf(element)) }
    },
  }
}
