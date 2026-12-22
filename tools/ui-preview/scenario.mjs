// The interface's parts, met the way a person meets them (#437): the main menu with its
// preferences open, the pointer on one row and the keyboard on the next; a tool at rest,
// under the pointer, pressed, chosen and on the keyboard, with its hint; the shortcuts
// dialog. The same steps run on the old interface, to take the readings kept in
// legacy-readings.json, and on this preview page, to check the parts against them, so both
// are read alike: by role and test id, sizes in CSS pixels, the tile whichever layer draws it.

// Runs in the page: what the steps read. The toolbar's steps (toolbar-scenario.mjs) read with it too.
export const measure = () => {
  const round = v => Math.round(v * 10000) / 10000
  const box = e => { if (!e) return null; const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(round) }
  const style = (e, props, pseudo) => { const s = getComputedStyle(e, pseudo); return Object.fromEntries(props.map(p => [p, s.getPropertyValue(p)])) }
  // A gradient as it paints: written to the right or at 90deg, from any colour with nothing of it
  // (gradients mix by premultiplied colour, so a clear grey is clear), stops at the ends unsaid.
  const gradient = image => image.replace(/\bto right\b/, '90deg').replace(/\bto top\b/, '0deg').replace(/rgba\(\d+, \d+, \d+, 0\)/g, 'transparent')
    .replace(/ 0%,/, ',').replace(/ 100%\)$/, ')')
  // The tile is drawn by a ::before or an ::after; hidden, it is null whichever way it is hidden.
  const tile = e => {
    for (const pseudo of ['::before', '::after']) {
      const s = getComputedStyle(e, pseudo)
      if (s.content === 'none' || s.content === 'normal') continue
      if (s.opacity === '0' || (s.backgroundColor === 'rgba(0, 0, 0, 0)' && s.backgroundImage === 'none')) return null
      return { color: s.backgroundColor, image: gradient(s.backgroundImage), inset: s.inset, radius: s.borderRadius }
    }
    return null
  }
  // The ring as it is drawn: the part's own outline, or else the border of a box of its own (::after,
  // #775), named as the old interface's outline was: how far inside the part its inner edge lies,
  // and the corner an outline so far in was given (the drawn corner plus how far in the box is).
  const drawnRing = e => {
    const own = getComputedStyle(e)
    if (own.outlineStyle !== 'none') {
      return { style: own.outlineStyle, width: own.outlineWidth, color: own.outlineColor, offset: own.outlineOffset, radius: own.borderRadius }
    }
    const s = getComputedStyle(e, '::after')
    if (s.content === 'none' || s.content === 'normal' || s.borderTopStyle === 'none') return null
    const inset = parseFloat(s.top), offset = `${-(inset + parseFloat(s.borderTopWidth))}px`
    const radius = `${parseFloat(s.borderTopLeftRadius) + inset}px`
    return { style: s.borderTopStyle, width: s.borderTopWidth, color: s.borderTopColor, offset, radius }
  }
  const ring = e => {
    const drawn = drawnRing(e)
    return drawn && { outline: `${drawn.color} ${drawn.style} ${drawn.width}`, offset: drawn.offset, radius: drawn.radius }
  }
  // A row as what shows in it: each piece's left edge and width, the same piece once.
  const row = e => {
    const pieces = []
    for (const part of e.querySelectorAll('*')) {
      if (part.closest('svg') && part.tagName.toLowerCase() !== 'svg') continue
      const r = part.getBoundingClientRect()
      if (!r.width) continue
      const text = part.children.length ? '' : part.textContent.trim()
      const piece = `${text}@${round(r.x)}/${round(r.width)}`
      if (pieces.at(-1) !== piece) pieces.push(piece)
    }
    return [e.textContent.trim(), box(e), ...pieces]
  }
  const rows = () => [...document.querySelectorAll('[role="menuitem"], [role="menuitemcheckbox"]')].map(row)
  const named = text => [...document.querySelectorAll('[role="menuitem"], [role="menuitemcheckbox"]')].find(e => e.textContent.trim() === text)
  // The lines drawn across a menu, wherever they are drawn: from its left and top, how long,
  // how thick and in what colour.
  const lines = menu => {
    const m = box(menu), found = []
    for (const e of menu.querySelectorAll('*')) {
      const s = getComputedStyle(e), r = box(e)
      for (const [side, y] of [['top', r[1]], ['bottom', r[1] + r[3]]]) {
        const width = parseFloat(s.getPropertyValue(`border-${side}-width`))
        if (width && s.getPropertyValue(`border-${side}-style`) !== 'none') {
          found.push([round(r[0] - m[0]), round((side === 'top' ? y : y - width) - m[1]), r[2], width, s.getPropertyValue(`border-${side}-color`)])
        }
      }
    }
    return found.sort((a, b) => a[1] - b[1])
  }
  const menus = () => [...document.querySelectorAll('[role="menu"]')].map(e => ({
    box: box(e), ...style(e, ['background-color', 'border-radius', 'box-shadow']), lines: lines(e),
  }))
  const testId = id => document.querySelector(`[data-testid="${id}"]`)
  const icon = e => { const i = e.querySelector('svg, .ui-icon'); return i && { box: box(i), color: getComputedStyle(i).color } }
  // A button as it shows: its box, its tile, its ring and its icon, the icon placed in it.
  const button = id => {
    const e = testId(id), b = box(e), i = icon(e)
    return { box: b, tile: tile(e), ring: ring(e), icon: i && { at: [round(i.box[0] - b[0]), round(i.box[1] - b[1]), i.box[2], i.box[3]], color: i.color } }
  }
  const tooltip = id => {
    const b = box(testId(id)), t = document.querySelector('[role="tooltip"]')?.parentElement
    if (!t) return null
    const at = r => r && [round(r[0] - b[0]), round(r[1] - b[1]), r[2], r[3]]
    return { at: at(box(t)), point: at(box(t.querySelector('svg'))), text: t.querySelector('[role="tooltip"]').textContent,
      ...style(t, ['background-color', 'color', 'padding', 'border-radius', 'font-size', 'font-weight', 'line-height']),
      pointColor: getComputedStyle(t.querySelector('svg')).fill }
  }
  // A part found by its test id, the first that shows (a menu may keep a hidden copy).
  const find = id => [...document.querySelectorAll(`[data-testid="${id}"]`)].find(e => e.getBoundingClientRect().width) ?? null
  // An icon as its drawing, inline or painted through a mask (toolbar-scenario.mjs reads alike).
  const shape = e => {
    const i = e && e.querySelector('svg, .ui-icon')
    if (!i) return null
    let svg = i
    if (i.tagName.toLowerCase() !== 'svg') {
      const address = getComputedStyle(i).maskImage.match(/url\("(.*)"\)/)?.[1]
      if (!address) return null
      svg = new DOMParser().parseFromString(decodeURIComponent(address.replace(/^data:image\/svg\+xml,/, '')), 'image/svg+xml').documentElement
    }
    return [...svg.children].map(c => [c.tagName.toLowerCase(), ...[...c.attributes].filter(a => !['class', 'key'].includes(a.name))
      .map(a => `${a.name}=${a.value}`).sort()].join(' '))
  }
  // How words are drawn: grey or coloured edges, and laid out for legibility or speed.
  const drawn = ['-webkit-font-smoothing', 'text-rendering']
  // The words on a button, placed from its corner.
  const words = e => {
    const t = [...e.querySelectorAll('span')].find(s => !s.children.length && s.textContent.trim() && s.getBoundingClientRect().width)
    const at = (b, from) => [round(b[0] - from[0]), round(b[1] - from[1]), b[2], b[3]]
    return t && { text: t.textContent.trim(), at: at(box(t), box(e)), ...style(t, ['font-size', 'font-weight', 'line-height', 'color', ...drawn]) }
  }
  const look = id => {
    const e = find(id)
    if (!e) return null
    const b = box(e), i = icon(e)
    return { box: b, tile: tile(e), ring: ring(e), ...style(e, ['color', 'background-color', 'border-radius', 'cursor']),
      label: e.getAttribute('aria-label'), pressed: e.getAttribute('aria-pressed'), tab: e.tabIndex,
      icon: i && { at: [round(i.box[0] - b[0]), round(i.box[1] - b[1]), i.box[2], i.box[3]], color: i.color }, shape: shape(e), words: words(e) }
  }
  // Where a zone or panel is painted: its own background, or a layer under it, as the old one paints
  // it, with the rim each side is drawn with (the old zones' is the board's colour, #442, #439).
  const rim = s => ['Top', 'Right', 'Bottom', 'Left']
    .map(side => parseFloat(s[`border${side}Width`]) ? `${s[`border${side}Width`]} ${s[`border${side}Color`]}` : '0')
  const painted = e => {
    const own = getComputedStyle(e), b = box(e)
    if (own.backgroundColor !== 'rgba(0, 0, 0, 0)') return { box: b, color: own.backgroundColor, radius: own.borderRadius, rim: rim(own) }
    for (const pseudo of ['::before', '::after']) {
      const s = getComputedStyle(e, pseudo)
      if (s.content === 'none' || s.content === 'normal' || s.opacity === '0' || s.backgroundColor === 'rgba(0, 0, 0, 0)') continue
      const [top, right, bottom, left] = ['top', 'right', 'bottom', 'left'].map(side => parseFloat(s[side]) || 0)
      return { box: [b[0] + left, b[1] + top, b[2] - left - right, b[3] - top - bottom].map(round), color: s.backgroundColor, radius: s.borderRadius,
        rim: rim(s) }
    }
    return null
  }
  // The dialog by its own corner: the old one's width follows its content, this one's is set.
  const dialog = () => {
    const content = document.querySelector('[role="dialog"]')
    if (!content) return null
    const c = box(content), header = content.firstElementChild, close = header.querySelector('button')
    const title = content.querySelector('h1, h2, h3') || header.firstElementChild
    // Stretched across: its left, top and right edges from the dialog's, and its height.
    const across = r => [round(r[0] - c[0]), round(r[1] - c[1]), round(r[0] + r[2] - c[0] - c[2]), r[3]]
    // Kept to the right: its right and top edges from the dialog's, and its size.
    const right = r => [round(r[0] + r[2] - c[0] - c[2]), round(r[1] - c[1]), r[2], r[3]]
    return { top: c[1], height: c[3], centred: Math.abs((innerWidth - c[2]) / 2 - c[0]) < 0.01,
      header: across(box(header)), title: across(box(title)), close: right(box(close)), closeIcon: right(box(close.querySelector('svg, .ui-icon'))),
      closeFocused: document.activeElement === close, closeRing: ring(close),
      overlay: getComputedStyle(content.parentElement).backgroundColor,
      ...style(content, ['background-color', 'border-radius', 'box-shadow']),
      ...Object.fromEntries(Object.entries(style(header, ['border-bottom', 'padding-left'])).map(([k, v]) => [`header-${k}`, v])),
      'title-font': style(title, ['font-size', 'font-weight', 'color']), bodyPadding: getComputedStyle(content.children[1]).padding,
      scrollbar: getComputedStyle(content.children[1], '::-webkit-scrollbar').display === 'none'
        || getComputedStyle(content.children[1]).scrollbarWidth === 'none' }
  }
  return { box, style, rows, named, menus, button, tooltip, dialog, tile, ring, drawnRing, icon, testId, find, shape, drawn, words, look, painted,
    focused: () => document.activeElement?.textContent.trim() }
}

// An error in the page comes back as its message, which Electron would otherwise drop.
async function call(driver, expression) {
  const helpers = 'box, rows, named, menus, button, tooltip, dialog, tile, ring, drawnRing, testId, focused'
  const answer = await driver.run(`(() => { try { const { ${helpers} } = (${measure})(); return { value: ${expression} } }
    catch (error) { return { error: String(error.stack) } } })()`)
  if (answer.error) throw new Error(`页面里读 ${expression} 出错：${answer.error}`)
  return answer.value
}
const centre = b => [b[0] + b[2] / 2, b[1] + b[3] / 2]
const away = [1300, 600]

// `openDialog(driver)` opens the shortcuts dialog the way the target does it from a click.
export async function readParts(driver, { openDialog }) {
  const readings = {}, move = async ([x, y], ms = 200) => { await driver.mouse('mouseMoved', x, y); await driver.wait(ms) }
  await move(away)
  // Where undo sits is the row's (#439); how it looks is the part's.
  readings.zone = {
    menu: await call(driver, "button('main-menu.button')"),
    undo: await call(driver, "(({ box, ...look }) => ({ size: box.slice(2), ...look }))(button('quick-actions.undo'))"),
  }
  await move(centre(await call(driver, "button('main-menu.button').box")), 300)
  readings.zone.menuHovered = await call(driver, "button('main-menu.button')")

  await driver.click(...centre(await call(driver, "button('main-menu.button').box"))); await move(away, 400)
  readings.menu = { menus: await call(driver, 'menus()'), rows: await call(driver, 'rows()') }
  const preferences = await call(driver, "box(named('偏好'))")
  await move([preferences[0] + 20, preferences[1] + preferences[3] / 2], 700)
  await move(centre(await call(driver, "box(named('专注模式⌘.'))")), 300)
  readings.pointer = {
    menus: await call(driver, 'menus()'), rows: await call(driver, 'rows()'),
    hovered: await call(driver, "[tile(named('专注模式⌘.')), ring(named('专注模式⌘.'))]"),
    open: await call(driver, "[tile(named('偏好')), ring(named('偏好'))]"),
  }
  await driver.key('ArrowDown', 'ArrowDown', 0, { vk: 40 })
  readings.keyboard = {
    focused: await call(driver, 'focused()'), tile: await call(driver, "tile(named('边缘滚动'))"), ring: await call(driver, "ring(named('边缘滚动'))"),
    hovered: await call(driver, "[tile(named('专注模式⌘.')), ring(named('专注模式⌘.'))]"),
  }
  for (let i = 0; i < 3 && (await call(driver, 'menus().length')); i++) await driver.key('Escape', 'Escape', 0, { vk: 27 })
  await move(away)

  const hand = await call(driver, "button('tools.hand').box")
  readings.tools = { select: await call(driver, "button('tools.select')"), hand: await call(driver, "button('tools.hand')") }
  await move(centre(hand), 250)
  readings.tools.hovered = await call(driver, "button('tools.hand')")
  await driver.wait(900)
  readings.tooltip = await call(driver, "tooltip('tools.hand')")
  await driver.mouse('mousePressed', ...centre(hand)); await driver.wait(150)
  readings.tools.pressed = await call(driver, "button('tools.hand')")
  await driver.mouse('mouseReleased', ...centre(hand)); await move(away, 250)
  readings.tools.chosen = { hand: await call(driver, "button('tools.hand')"), select: await call(driver, "button('tools.select')") }
  // The keyboard's ring: Tab first (a modifier alone does not count), so focus put on a tool is the keyboard's.
  await driver.key('Tab', 'Tab', 0, { vk: 9 })
  await driver.run(`document.querySelector('[data-testid="tools.hand"]').focus()`); await driver.wait(150)
  readings.tools.keyboard = { hand: await call(driver, "button('tools.hand')") }
  await driver.run(`document.querySelector('[data-testid="tools.select"]').focus()`); await driver.wait(150)
  readings.tools.keyboard.select = await call(driver, "button('tools.select')")
  await driver.wait(900)
  readings.tools.keyboard.tooltip = await call(driver, "tooltip('tools.select')")

  await openDialog(driver); await move([5, 5], 700)
  readings.dialog = await call(driver, 'dialog()')
  await driver.key('Tab', 'Tab', 0, { vk: 9 }); await driver.key('Tab', 'Tab', 8, { vk: 9 })
  readings.dialog.keyboardRing = await call(driver, 'dialog().closeRing')
  await driver.key('Escape', 'Escape', 0, { vk: 27 })
  readings.dialogClosed = await call(driver, 'dialog()')
  return readings
}
