// What an English page shows that a person could not read in full (#539), found in the page:
// `cut`, words a box hides part of (it clips them; a list that scrolls is read by scrolling); `spill`, words that
// stick out of the button, row or panel they are written in; `outside`, words beyond the window;
// `placeholder`, a field's hint longer than the field; `chinese`, any Chinese shown, kept for
// screen readers or in a name a screen reader reads. The board's shapes and pages shown in frames
// are not read. Chinese inside `pending.areas` or saying one of `pending.sentences` (whose English
// another ticket brings, english-pending.mjs) is listed apart.
// Run in the page as `(${scanPage})(options)`, so it uses nothing from outside itself.
export function scanPage({ skip, pending }) {
  // `tolerance`: how far past an edge still counts as inside, for a box's sub-pixel rounding.
  const tolerance = 1, findings = [], shown = new Set()
  const isChinese = said => /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/.test(said)
  const styles = new Map(), style = element => styles.get(element) ?? styles.set(element, getComputedStyle(element)).get(element)
  // Not heard either: what screen readers skip too.
  const unheard = element => Boolean(element.closest(`${skip}, [aria-hidden="true"], [inert]`)) || !element.checkVisibility({ visibilityProperty: true })
  // Not seen, though maybe heard: clipped to nothing, a box of a pixel that hides the rest, put
  // wholly beyond the window until it is needed (the link that moves the focus to the board), or
  // see-through. A box laid out as its children only (display: contents) is where they are.
  const away = new Map()
  const isAway = element => {
    if (!element || element === document.body) return false
    if (away.has(element)) return away.get(element)
    const look = style(element), box = element.getBoundingClientRect(), boxless = look.display === 'contents'
    const gone = element.matches(skip) || look.display === 'none' || look.visibility === 'hidden' || Number(look.opacity) === 0
      || (!boxless && ((look.position === 'absolute' && look.clip !== 'auto') || (box.width <= 1 && box.height <= 1 && look.overflow !== 'visible')
        || box.right <= 0 || box.bottom <= 0 || box.left >= innerWidth || box.top >= innerHeight))
      || isAway(element.parentElement)
    away.set(element, gone)
    return gone
  }
  const named = element => {
    for (let at = element; at && at !== document.body; at = at.parentElement) {
      const id = at.getAttribute('data-testid') || at.getAttribute('aria-label') || (at.getAttribute('role') && `[role=${at.getAttribute('role')}]`)
      if (id) return `${id}${at === element ? '' : ` › ${element.tagName.toLowerCase()}`}`
    }
    return `${element.tagName.toLowerCase()}.${[...element.classList].join('.')}`
  }
  const clips = value => value !== 'visible'
  // A box a person sees around words: a button, a row, a panel, a hint; its edge is where they end.
  const framed = element => {
    const look = style(element)
    return element.matches('button, input, select, [role=button], [role=menuitem], [role=menuitemradio], [role=menuitemcheckbox], [role=option],'
      + ' [role=tab], [role=tooltip], [role=dialog], [role=menu], [role=listbox], [role=toolbar], [role=status], [role=alert]')
      || !/rgba\(\d+, \d+, \d+, 0\)|transparent/.test(look.backgroundColor) || look.boxShadow !== 'none'
      || ['Top', 'Right', 'Bottom', 'Left'].some(side => parseFloat(look[`border${side}Width`]) > 0)
  }
  // No areas left is an empty selector, which closest would refuse.
  const expected = (element, text) => Boolean(pending.areas && element.closest(pending.areas)) || pending.sentences.some(sentence => text.includes(sentence))
  const report = (kind, text, element, rect, by, over) => findings.push({
    kind: kind === 'chinese' && expected(element, text) ? 'pending' : kind, text: text.slice(0, 120), where: named(element),
    by: by && named(by), over: Math.round(over * 10) / 10,
    box: [rect.left, rect.top, rect.width, rect.height].map(Math.round),
  })
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent.replace(/\s+/g, ' ').trim(), element = node.parentElement
    if (!text || !element || unheard(element)) continue
    const range = document.createRange()
    range.selectNodeContents(node)
    const rect = range.getBoundingClientRect()
    if (isChinese(text)) report('chinese', text, element, rect)
    if (isAway(element) || !rect.width || !rect.height) continue
    shown.add(text)
    let found = false, boxed = false, scrolls = { x: false, y: false }
    for (let at = element; at && at !== document.documentElement && !found; at = at.parentElement) {
      const look = style(at), box = at.getBoundingClientRect()
      const left = box.left + at.clientLeft, top = box.top + at.clientTop
      const inner = { left, top, right: left + at.clientWidth, bottom: top + at.clientHeight }
      const overX = Math.max(inner.left - rect.left, rect.right - inner.right), overY = Math.max(inner.top - rect.top, rect.bottom - inner.bottom)
      // Beyond a list that scrolls that way, a box around it hides only what is scrolled out of view.
      const hides = value => ['hidden', 'clip'].includes(value)
      const cutX = !scrolls.x && hides(look.overflowX) && overX > tolerance, cutY = !scrolls.y && hides(look.overflowY) && overY > tolerance
      if (cutX || cutY) {
        report('cut', text, element, rect, at, cutX ? overX : overY)
        found = true
        break
      }
      if (['auto', 'scroll'].includes(look.overflowX)) scrolls.x = true
      if (['auto', 'scroll'].includes(look.overflowY)) scrolls.y = true
      // Only the nearest box drawn around them: a hint set above its toolbar is in its own box.
      const outer = Math.max(box.left - rect.left, rect.right - box.right, box.top - rect.top, rect.bottom - box.bottom)
      if (!boxed && at !== document.body && framed(at)) {
        boxed = true
        if (!clips(look.overflowX) && outer > tolerance) {
          report('spill', text, element, rect, at, outer)
          found = true
        }
      }
    }
    if (found) continue
    const outX = Math.max(-rect.left, rect.right - innerWidth), outY = Math.max(-rect.top, rect.bottom - innerHeight)
    if ((!scrolls.x && outX > tolerance) || (!scrolls.y && outY > tolerance)) report('outside', text, element, rect, null, Math.max(outX, outY))
  }
  // Buttons pushed past the window's edge by longer words: one cut by the edge, or one wholly beyond
  // it in a toolbar, menu or panel that still shows (a part wholly away, like a skip link, is not).
  const edge = rect => rect.left < -tolerance || rect.top < -tolerance || rect.right > innerWidth + tolerance || rect.bottom > innerHeight + tolerance
  const beyond = rect => rect.right <= 0 || rect.bottom <= 0 || rect.left >= innerWidth || rect.top >= innerHeight
  const controls = 'button, input, select, [role=button], [role=menuitem], [role=menuitemradio], [role=menuitemcheckbox], [role=tab], [role=option]'
  for (const control of document.body.querySelectorAll(controls)) {
    const look = style(control), rect = control.getBoundingClientRect()
    if (!rect.width || !rect.height || control.closest(skip) || !control.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue
    const group = control.parentElement?.closest('[role=toolbar], [role=menu], [role=dialog], [role=group], [role=listbox], [role=tablist]')
    const pushed = beyond(rect) ? group && !beyond(group.getBoundingClientRect()) : edge(rect)
    const name = control.getAttribute('aria-label') || control.textContent.trim() || control.tagName.toLowerCase()
    if (pushed && look.position !== 'fixed') {
      report('outside', name, control, rect, null, Math.max(-rect.left, -rect.top, rect.right - innerWidth, rect.bottom - innerHeight))
      continue
    }
    // Or out of the panel it is in: the nearest box drawn around it that does not clip or scroll.
    let panel = control.parentElement
    while (panel && panel !== document.body && (panel.matches(controls) || !framed(panel))) panel = panel.parentElement
    if (!panel || panel === document.body || clips(style(panel).overflowX) || clips(style(panel).overflowY)) continue
    const box = panel.getBoundingClientRect()
    const out = Math.max(box.left - rect.left, rect.right - box.right, box.top - rect.top, rect.bottom - box.bottom)
    if (out > tolerance && !['fixed', 'absolute'].includes(look.position)) report('spill', name, control, rect, panel, out)
  }
  // A field's hint, measured in the field's own font against the room inside it: an input's on one
  // line, a text area's wrapped word by word into the lines it has.
  const measure = document.createElement('canvas').getContext('2d')
  for (const field of document.querySelectorAll('input[placeholder], textarea[placeholder]')) {
    if (field.value || isAway(field) || !field.getClientRects().length) continue
    const look = style(field), hint = field.placeholder
    measure.font = `${look.fontStyle} ${look.fontWeight} ${look.fontSize} ${look.fontFamily}`
    const room = field.clientWidth - parseFloat(look.paddingLeft) - parseFloat(look.paddingRight)
    if (field.tagName === 'INPUT') {
      const width = measure.measureText(hint).width
      if (width > room + tolerance) report('placeholder', hint, field, field.getBoundingClientRect(), field, width - room)
      continue
    }
    let lines = 1, line = ''
    for (const word of hint.split(/\s+/)) {
      const longer = line ? `${line} ${word}` : word
      const wraps = line && measure.measureText(longer).width > room
      if (wraps) lines++
      line = wraps ? word : longer
    }
    const height = lines * (parseFloat(look.lineHeight) || parseFloat(look.fontSize) * 1.2)
    const tall = field.clientHeight - parseFloat(look.paddingTop) - parseFloat(look.paddingBottom)
    if (height > tall + tolerance) report('placeholder', hint, field, field.getBoundingClientRect(), field, height - tall)
  }
  // Names read aloud: on everything shown, and on what is kept for screen readers.
  for (const element of document.body.querySelectorAll('[aria-label], [title], [alt], [placeholder], [aria-description]')) {
    if (element.closest(`${skip}, [aria-hidden="true"], [inert]`) || !element.checkVisibility({ visibilityProperty: true })) continue
    for (const name of ['aria-label', 'title', 'alt', 'placeholder', 'aria-description']) {
      const said = element.getAttribute(name)?.trim()
      if (said && isChinese(said)) {
        report('chinese', `${name}: ${said}`, element, element.getBoundingClientRect())
      }
    }
  }
  return { findings, shown: [...shown] }
}

// Words the scanner must find (#539): put in the page before a part is walked, and read once, so
// a scanner that stopped seeing would fail the check rather than pass it. `probes` says what each
// must be found as; the Chinese word, as chinese.
export function probePage({ word }) {
  const probe = document.createElement('div')
  probe.setAttribute('data-english-probe', '')
  probe.style.cssText = 'position:fixed;left:8px;top:8px;z-index:2147483647;display:flex;gap:8px'
  probe.innerHTML = '<button style="width:60px;overflow:hidden;white-space:nowrap">Probe words longer than their button</button>'
    + '<div style="width:60px;border:1px solid;white-space:nowrap">Probe words out of their box</div><span></span>'
    + '<div role="toolbar"><button style="position:relative;left:100vw">Probe button beyond</button></div>'
    + '<div style="width:60px;border:1px solid"><button style="width:120px">Probe panel</button></div>'
  probe.querySelector('span').textContent = word
  document.body.append(probe)
}
export const probes = {
  'Probe words longer than their button': 'cut', 'Probe words out of their box': 'spill', 'Probe button beyond': 'outside', 'Probe panel': 'spill',
}
export const unprobe = 'document.querySelector("[data-english-probe]")?.remove()'
