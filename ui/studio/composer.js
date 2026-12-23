// The box a message is written in: words with references among them, each a small block the caret steps over
// whole. The browser does the writing (its input methods, its selection); this keeps the blocks in order,
// tells what has been written, and has its own undo, since the browser's knows nothing of the blocks.
const gap = '\u200b'
const bare = text => text.replaceAll(gap, '')

export function createComposer(element, { draw, onChange, onKey, onGone, onTyping, onQuery, onFiles, alive = () => true }) {
  const document = element.ownerDocument,
    view = document.defaultView
  const blocks = new Map(),
    places = new Map()
  let composing = false,
    writing = false,
    past = [],
    future = [],
    stamp = 0,
    held = null,
    armed = null
  const isBlock = node => node?.nodeType === 1 && Boolean(node.dataset?.key)
  const text = node => (node.nodeName === 'BR' ? '\n' : bare(node.textContent))
  const size = node => (isBlock(node) ? 1 : text(node).length)

  // Places in the message are counted in characters, a block as one.
  function indexAt(node, offset) {
    if (node === element) {
      let sum = 0
      for (const child of [...element.childNodes].slice(0, offset)) sum += size(child)
      return sum
    }
    let top = node
    while (top.parentNode && top.parentNode !== element) top = top.parentNode
    if (top.parentNode !== element) return null
    let sum = 0
    for (let one = top.previousSibling; one; one = one.previousSibling) sum += size(one)
    if (isBlock(top)) return sum + 1
    return sum + (node.nodeType === 3 ? bare(node.data.slice(0, offset)).length : 0)
  }
  function range() {
    const chosen = view.getSelection()
    if (!chosen?.rangeCount || !element.contains(chosen.anchorNode)) return null
    const a = indexAt(chosen.anchorNode, chosen.anchorOffset),
      b = indexAt(chosen.focusNode, chosen.focusOffset)
    return a === null || b === null ? null : [Math.min(a, b), Math.max(a, b)]
  }
  const length = () => [...element.childNodes].reduce((sum, node) => sum + size(node), 0)
  // Where in the nodes a place is. The caret is put there only while the box has the keys: a browser may
  // give them to a box whose selection is set.
  function locate(index) {
    let left = Math.max(0, Math.min(index, length()))
    for (const node of element.childNodes) {
      if (isBlock(node)) {
        if (!left) return [element, [...element.childNodes].indexOf(node)]
        left--
        continue
      }
      const own = text(node).length
      if (left > own || node.nodeType !== 3) {
        left -= own
        continue
      }
      let at = 0
      for (let seen = 0; at < node.data.length && (seen < left || node.data[at] === gap); at++) if (node.data[at] !== gap) seen++
      return [node, at]
    }
    return [element, element.childNodes.length]
  }
  // Words may come in while a menu has the keys: then too the caret is this box's.
  const mine = () => writing || document.activeElement === element
  const place = index => {
    if (mine()) view.getSelection().collapse(...locate(index))
  }
  const spotAt = (from, to = from) => {
    const spot = document.createRange()
    spot.setStart(...locate(from))
    spot.setEnd(...locate(to))
    return spot
  }

  // Text on both sides of every block, for the caret to stand in; nowhere else a gap.
  function tidy() {
    if (composing) return
    const at = mine() ? range() : null
    if (element.childNodes.length === 1 && element.firstChild.nodeName === 'BR') element.textContent = ''
    for (const node of [...element.childNodes])
      if (node.nodeType === 1 && !isBlock(node) && node.nodeName !== 'BR') node.replaceWith(node.textContent)
    element.normalize()
    for (const node of element.querySelectorAll('[data-key]')) {
      if (node.previousSibling?.nodeType !== 3) node.before(gap)
      if (node.nextSibling?.nodeType !== 3) node.after(gap)
    }
    for (const node of element.childNodes) if (node.nodeType === 3 && node.data.includes(gap) && bare(node.data)) node.data = bare(node.data)
    if (at && at[0] === at[1]) place(at[0])
  }
  const items = () => {
    const out = []
    for (const node of element.childNodes) {
      if (isBlock(node)) out.push({ key: node.dataset.key, block: blocks.get(node.dataset.key) })
      else {
        const words = text(node)
        if (!words) continue
        if (out.at(-1)?.text !== undefined) out.at(-1).text += words
        else out.push({ text: words })
      }
    }
    return out
  }
  const empty = () => !items().some(one => one.block || one.text.trim())
  function tell(reason = 'text') {
    const now = items(),
      keys = new Set(now.map(one => one.key).filter(Boolean))
    const gone = [...blocks.keys()].filter(key => !keys.has(key))
    for (const key of gone) blocks.delete(key)
    let at = 0
    for (const one of now) {
      if (one.key) places.set(one.key, at)
      at += one.key ? 1 : one.text.length
    }
    element.toggleAttribute('data-empty', !now.length || now.every(one => one.text !== undefined && !one.text.length))
    if (gone.length && reason !== 'sync') onGone?.(gone)
    onChange?.(now)
    query()
  }

  // What is being looked for behind an @ or a / before the caret.
  function query() {
    const at = range(),
      node = view.getSelection().anchorNode
    if (!at || at[0] !== at[1] || node?.nodeType !== 3) return onQuery?.(null)
    const before = bare(node.data.slice(0, view.getSelection().anchorOffset)),
      found = /(^|[\s，。；：、])([@/])([^\s@/，。]{0,16})$/.exec(before) ?? /()(@)([^\s@/，。]{0,16})$/.exec(before)
    onQuery?.(found ? { kind: found[2], words: found[3], from: at[0] - found[3].length - 1, to: at[0] } : null)
  }

  const shot = () => ({ items: items(), at: range()?.[1] ?? length() })
  function keep(kind) {
    const now = performance.now()
    if (kind === 'typing' && held?.kind === 'typing' && now - held.at < 900) {
      held.at = now
      stamp = Date.now()
      return
    }
    past.push(shot())
    if (past.length > 100) past.shift()
    future = []
    held = { kind, at: now }
    stamp = Date.now()
  }
  function fill({ items: list, at }, reason) {
    element.replaceChildren(
      ...list
        .filter(one => !one.key || alive(one.key, one.block))
        .map(one => {
          if (!one.key) return document.createTextNode(one.text)
          blocks.set(one.key, one.block)
          return make(one.key, one.block)
        }),
    )
    tidy()
    place(at)
    tell(reason)
  }
  function make(key, block) {
    const node = document.createElement('span')
    node.className = 'st-chip'
    node.contentEditable = 'false'
    node.dataset.key = key
    node.dataset.kind = block.kind
    draw(node, block)
    return node
  }
  const nodeOf = key => [...element.children].find(node => node.dataset?.key === key) ?? null
  const disarm = () => {
    armed?.removeAttribute('data-armed')
    armed = null
  }

  function insert(key, block, { at, quiet = false, fresh = true } = {}) {
    if (!quiet) keep('block')
    const now = mine() ? range() : null,
      index = at ?? now?.[1] ?? length(),
      node = make(key, block)
    if (fresh) {
      node.dataset.new = ''
      node.addEventListener('animationend', () => node.removeAttribute('data-new'), { once: true })
    }
    blocks.set(key, block)
    spotAt(index).insertNode(node)
    tidy()
    place(now && now[1] < index ? now[1] : now && at !== undefined ? now[1] + 1 : index + 1)
    tell(quiet ? 'sync' : 'block')
  }
  function write(words) {
    keep('words')
    const at = mine() ? range() : null,
      index = at?.[0] ?? length()
    if (at && at[0] !== at[1]) spotAt(...at).deleteContents()
    spotAt(index).insertNode(document.createTextNode(words))
    tidy()
    place(index + words.length)
    tell()
    toCaret()
  }
  function cut(from, to) {
    spotAt(from, to).deleteContents()
    tidy()
    place(from)
  }
  // The block right before or behind the caret, its gap not counted.
  function beside(way) {
    const chosen = view.getSelection(),
      at = range()
    if (!at || at[0] !== at[1]) return null
    let node = chosen.anchorNode,
      offset = chosen.anchorOffset
    if (node === element) {
      const near = element.childNodes[way < 0 ? offset - 1 : offset]
      return isBlock(near) ? near : near?.nodeType === 3 && !bare(near.data) ? pick(near, way) : null
    }
    if (node.nodeType !== 3) return null
    const rest = way < 0 ? node.data.slice(0, offset) : node.data.slice(offset)
    return bare(rest) ? null : pick(node, way)
  }
  const pick = (node, way) => {
    const near = way < 0 ? node.previousSibling : node.nextSibling
    return isBlock(near) ? near : null
  }
  const toCaret = () => {
    if (element.scrollHeight > element.clientHeight && range()?.[1] === length()) element.scrollTop = element.scrollHeight
  }

  function key(event) {
    if (composing || event.isComposing || event.keyCode === 229) {
      if (event.keyCode === 229 && !composing) onTyping?.()
      return
    }
    if (onKey?.(event)) {
      event.preventDefault()
      event.stopPropagation()
      return
    }
    const mod = event.metaKey || event.ctrlKey
    if (mod && event.key.toLowerCase() === 'z') {
      event.preventDefault()
      event.shiftKey ? redo() : undo()
      return
    }
    if (event.key === 'Enter' && event.shiftKey) {
      event.preventDefault()
      write(range()?.[1] === length() && !items().at(-1)?.text?.endsWith('\n') ? '\n\n' : '\n')
      if (range()?.[1] === length()) place(length() - 1)
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      return
    }
    if (['ArrowLeft', 'ArrowRight'].includes(event.key) && !mod && !event.altKey && !event.shiftKey) {
      const near = beside(event.key === 'ArrowLeft' ? -1 : 1),
        at = range()
      if (near) {
        event.preventDefault()
        disarm()
        place(at[0] + (event.key === 'ArrowLeft' ? -1 : 1))
        return
      }
    }
    if (['Backspace', 'Delete'].includes(event.key) && !mod && !event.altKey) {
      const near = beside(event.key === 'Backspace' ? -1 : 1)
      if (near) {
        event.preventDefault()
        if (armed === near) {
          disarm()
          remove(near.dataset.key)
        } else {
          disarm()
          armed = near
          near.dataset.armed = ''
        }
        return
      }
    }
    disarm()
    if (event.key.length === 1 && !mod) onTyping?.()
  }
  function remove(name, { quiet = false } = {}) {
    const node = nodeOf(name)
    if (!node) return
    const index = indexAt(node, 0) - 1,
      at = mine() ? range() : null
    if (!quiet && blocks.get(name)?.kind !== 'mark') keep('block')
    node.remove()
    if (quiet) blocks.delete(name)
    tidy()
    place(!quiet || !at ? index : at[1] - (at[1] > index ? 1 : 0))
    tell(quiet ? 'sync' : 'block')
  }
  const undo = () => {
    const back = past.pop()
    if (!back) return false
    future.push(shot())
    held = null
    stamp = past.length ? stamp : 0
    fill(back, 'undo')
    return true
  }
  const redo = () => {
    const on = future.pop()
    if (!on) return false
    past.push(shot())
    held = null
    stamp = Date.now()
    fill(on, 'undo')
    return true
  }

  const listeners = {
    keydown: key,
    beforeinput(event) {
      if (event.inputType === 'historyUndo' || event.inputType === 'historyRedo') {
        event.preventDefault()
        event.inputType === 'historyUndo' ? undo() : redo()
        return
      }
      // Words that come without a key (spoken, or from the emoji panel): what waits above goes in before them.
      if (event.inputType === 'insertText' && event.data && !event.isComposing && onTyping?.()) {
        event.preventDefault()
        write(event.data)
        return
      }
      if (event.inputType === 'insertParagraph' || event.inputType === 'insertLineBreak' || event.inputType.startsWith('format')) {
        event.preventDefault()
        return
      }
      if (!event.isComposing) keep(/insertText|deleteContent/.test(event.inputType) && range()?.[0] === range()?.[1] ? 'typing' : 'words')
    },
    input() {
      if (!composing) {
        writing = true
        tidy()
        tell()
        toCaret()
        writing = false
      } else {
        element.removeAttribute('data-empty')
        query()
      }
    },
    compositionstart() {
      keep('words')
      composing = true
      element.removeAttribute('data-empty')
    },
    compositionend() {
      composing = false
      view.queueMicrotask(() => {
        tidy()
        tell()
        toCaret()
      })
    },
    paste(event) {
      event.preventDefault()
      const files = [...event.clipboardData.files].filter(file => file.type.startsWith('image/'))
      if (files.length) return onFiles?.(files)
      const words = event.clipboardData.getData('text/plain').replaceAll('\r\n', '\n')
      if (words) {
        onTyping?.()
        write(words)
      }
    },
    drop: event => event.preventDefault(),
    pointerdown: disarm,
    blur: disarm,
    click: query,
    keyup: event => {
      if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) query()
    },
  }
  for (const [type, listener] of Object.entries(listeners)) element.addEventListener(type, listener)
  element.toggleAttribute('data-empty', true)

  return {
    items,
    empty,
    insert,
    write,
    remove,
    nodeOf,
    blocks,
    length,
    has: name => blocks.has(name),
    at: name => places.get(name) ?? null,
    lastAt: () => (past.length ? stamp : 0),
    undo,
    redo,
    canRedo: () => future.length > 0,
    update(name, block) {
      const node = nodeOf(name)
      if (node) {
        blocks.set(name, block)
        node.dataset.kind = block.kind
        draw(node, block)
      }
    },
    // The words from an @ or a / to the caret, taken out for what was chosen.
    swap({ from, to }, then) {
      keep('words')
      cut(from, to)
      then(from)
    },
    clear() {
      past = []
      future = []
      held = null
      stamp = 0
      blocks.clear()
      places.clear()
      element.replaceChildren()
      tell('sync')
    },
    set(words) {
      keep('words')
      element.focus({ preventScroll: true })
      fill({ items: [{ text: words }], at: words.length })
    },
    focus(end = false) {
      const was = mine() && range()
      element.focus({ preventScroll: true })
      if (end || !was) place(length())
      toCaret()
    },
    // The caret right behind a block.
    behind(name) {
      element.focus({ preventScroll: true })
      place((places.get(name) ?? length()) + 1)
    },
    dispose() {
      for (const [type, listener] of Object.entries(listeners)) element.removeEventListener(type, listener)
    },
  }
}
