// What an eye would catch, measured in the page: words too faint for what they lie on, things in one row that are not in
// line, an icon out of its button's middle, an edge between two pixels, words cut without a sign of it, one thing over
// another or out of the window. Runs in the page; gives back what is wrong, in words.
export function look() {
  const found = [],
    app = document.querySelector('.st-app'),
    seen = one => {
      const box = one.getBoundingClientRect(),
        style = getComputedStyle(one)
      // Not what is one pixel large, there for screen readers only.
      if (Math.max(box.width, box.height) <= 1 || Math.min(box.width, box.height) <= 0.5) return false
      return style.visibility === 'visible' && !one.closest('[aria-hidden="true"] .st-made, .st-canvas')
    },
    name = one => {
      const own = one.getAttribute('aria-label') ?? one.textContent.trim().slice(0, 14),
        kind = [...one.classList].find(c => /^(st|ui)-/.test(c)) ?? one.closest('[class*="st-"], [class*="ui-"]')?.classList[0] ?? one.tagName
      return `${kind}「${own}」`
    },
    round = n => Math.round(n * 100) / 100
  const parts = [...document.querySelectorAll('.st-app *, .ui-menu, .ui-menu *, .ui-dialog, .ui-dialog *, .ui-tooltip, .ui-tooltip *')].filter(seen)

  // Colours as numbers, laid one over another.
  const pad = document.createElement('canvas').getContext('2d', { willReadFrequently: true }),
    known = new Map()
  const rgba = colour => {
    if (!known.has(colour)) {
      pad.canvas.width = pad.canvas.height = 1
      pad.fillStyle = colour
      pad.fillRect(0, 0, 1, 1)
      const [r, g, b, a] = pad.getImageData(0, 0, 1, 1).data
      known.set(colour, [r, g, b, a / 255])
    }
    return known.get(colour)
  }
  const over = (top, under) => [0, 1, 2].map(i => top[i] * top[3] + under[i] * (1 - top[3])).concat(1)
  const board = rgba(getComputedStyle(app).backgroundColor)
  const paper = one => {
    const layers = []
    for (let at = one; at; at = at.parentElement) {
      const style = getComputedStyle(at)
      if (/gradient|url/.test(style.backgroundImage)) return null
      const colour = rgba(style.backgroundColor)
      if (colour[3]) layers.push(colour)
      if (colour[3] > 0.99) break
    }
    const start = layers.at(-1)?.[3] > 0.99 ? layers.pop() : [...board.slice(0, 3), 1]
    return layers.reverse().reduce((under, top) => over(top, under), start)
  }
  const light = ([r, g, b]) => {
    const [x, y, z] = [r, g, b].map(v => v / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    return 0.2126 * x + 0.7152 * y + 0.0722 * z
  }
  const contrast = (a, b) => {
    const [x, y] = [light(a), light(b)].sort((m, n) => n - m)
    return (x + 0.05) / (y + 0.05)
  }
  const strength = one => {
    let all = 1
    for (let at = one; at && at !== document.body; at = at.parentElement) all *= Number(getComputedStyle(at).opacity)
    return all
  }
  const off = one => one.closest(':disabled, [aria-disabled="true"], [data-disabled], [data-ghost], .st-ghosts, [data-loading]')
  const faint = (one, colour, least, what) => {
    const under = paper(one),
      there = strength(one)
    // Let through wholly: a button that shows when the pointer comes.
    if (!under || there < 0.02) return
    const ink = rgba(colour),
      ratio = contrast(over([...ink.slice(0, 3), ink[3] * there], under), under)
    if (ratio < least) found.push(`字色太淡 ${name(one)} ${what} ${round(ratio)}（至少 ${least}）`)
  }
  for (const one of parts) {
    if (off(one)) continue
    const style = getComputedStyle(one),
      text = [...one.childNodes].some(node => node.nodeType === 3 && node.data.replace(/[\s\u200b]/g, ''))
    if (text) {
      const size = parseFloat(style.fontSize),
        large = size >= 24 || (size >= 18.6 && Number(style.fontWeight) >= 700)
      faint(one, style.color, large ? 3 : 4.5, `${size}px`)
    }
    if (one.tagName === 'svg' && one.closest('button, [role^="menuitem"]')) faint(one, style.color, 3, '图标')
    if (one.placeholder && !one.value) faint(one, getComputedStyle(one, '::placeholder').color, 4.5, '灰字')
  }

  // In line, in the middle, on whole pixels.
  const middle = box => ({ x: box.left + box.width / 2, y: box.top + box.height / 2 })
  const rows = [
    '.st-bar',
    '.st-dock',
    '.st-strip',
    '.st-agent-head',
    '.st-compose-foot',
    '.st-drawer-head',
    '.st-show-bar',
    '.st-result-foot',
    '.st-reply-foot',
    '.st-dialog-foot',
    '.st-pen',
    '.st-top',
  ].join()
  for (const row of document.querySelectorAll(rows)) {
    if (!seen(row)) continue
    const all = [...row.querySelectorAll('button')].filter(one => seen(one) && !one.closest('.st-flyout')),
      line = all.map(one => middle(one.getBoundingClientRect()).y)
    if (line.length > 1 && Math.max(...line) - Math.min(...line) > 0.5 && getComputedStyle(row).flexWrap !== 'wrap')
      found.push(`一行里高低不齐 ${name(row)} ${line.map(round).join(' ')}`)
  }
  for (const button of parts.filter(one => one.tagName === 'BUTTON' || /^menuitem/.test(one.getAttribute('role') ?? ''))) {
    const icon = button.querySelector(':scope > svg')
    if (!icon || !seen(icon)) continue
    const drawn = icon.getBoundingClientRect(),
      a = middle(drawn),
      b = middle(button.getBoundingClientRect()),
      alone = !button.textContent.trim() && button.children.length === 1
    // A card with its icon over its words: the two together belong in the middle, not the icon by itself.
    const rest = document.createRange()
    rest.setStartAfter(icon)
    rest.setEnd(button, button.childNodes.length)
    const words = rest.getBoundingClientRect()
    if (button.textContent.trim() && words.top >= drawn.bottom - 0.5) {
      // Of the icon only its strokes count: a plus carries far more empty room about it than the words under it do.
      const strokes = icon.getBBox(),
        unit = drawn.height / (icon.viewBox.baseVal?.height || drawn.height),
        top = drawn.top + (strokes.y - parseFloat(getComputedStyle(icon).strokeWidth) / 2) * unit,
        off = (top + words.bottom) / 2 - b.y
      // The words are measured by their box, which reaches a pixel or so past their strokes.
      if (Math.abs(off) > 1.25) found.push(`图标和字合起来上下不居中 ${name(button)} 差 ${round(off)}`)
    } else if (Math.abs(a.y - b.y) > 0.5) found.push(`图标上下不居中 ${name(button)} 差 ${round(a.y - b.y)}`)
    if (alone && Math.abs(a.x - b.x) > 0.5) found.push(`图标左右不居中 ${name(button)} 差 ${round(a.x - b.x)}`)
  }
  // What a bar holds stays on it; only what hangs from it (a menu, a box of words) may reach outside.
  const hangs = (one, bar) => {
    for (let at = one; at && at !== bar; at = at.parentElement) if (/absolute|fixed/.test(getComputedStyle(at).position)) return true
    return false
  }
  for (const bar of parts.filter(one => one.matches('.st-bar, .st-dock, .st-pen, .st-strip'))) {
    const edge = bar.getBoundingClientRect(),
      out = [...bar.querySelectorAll('*')].find(one => {
        const at = one.getBoundingClientRect()
        return seen(one) && !hangs(one, bar) && (at.right > edge.right + 0.5 || at.left < edge.left - 0.5)
      })
    if (out) found.push(`东西伸到条外面 ${name(out)} 超出 ${name(bar)}`)
  }
  // A button nobody gave a ground still wears the browser's own, a grey slab in the dark.
  for (const button of parts.filter(one => one.tagName === 'BUTTON')) {
    const ground = getComputedStyle(button).backgroundColor
    if (['rgb(239, 239, 239)', 'rgb(107, 107, 107)', 'rgba(239, 239, 239, 0.3)'].includes(ground))
      found.push(`按钮还是浏览器默认底色 ${name(button)} ${ground}`)
  }
  const step = 1 / devicePixelRatio,
    between = n => Math.abs(n / step - Math.round(n / step)) > 0.04
  // In a line with words a thing begins where they end, whatever that comes to, and the browser draws its edge on the next
  // pixel. Down the page, in a grid and for what has a place of its own only a wrong size puts an edge between two.
  const afterWords = one => {
    for (let at = one; at.parentElement; at = at.parentElement) {
      const style = getComputedStyle(at),
        row = getComputedStyle(at.parentElement)
      if (/absolute|fixed/.test(style.position)) return false
      if (/^inline/.test(style.display) && row.display === 'block') return true
      if (/flex/.test(row.display) && !/column/.test(row.flexDirection) && at.parentElement.textContent.trim()) return true
    }
    return false
  }
  for (const one of parts) {
    if (!/^(st|ui)-/.test(one.classList[0] ?? '') || one.closest('.st-marks, .st-making, .st-flyout, .st-peek')) continue
    const { left, right, top } = one.getBoundingClientRect(),
      style = getComputedStyle(one)
    if (style.backgroundColor === 'rgba(0, 0, 0, 0)' && style.boxShadow === 'none' && style.borderTopWidth === '0px') continue
    const across = between(left) && !(one.textContent.trim() && !between(right)) && !afterWords(one)
    if (across || between(top)) found.push(`边落在两个像素中间 ${name(one)} 左 ${round(left)} 上 ${round(top)}`)
  }

  // Words cut, things over one another, things out of the window.
  for (const one of parts) {
    const style = getComputedStyle(one),
      direct = [...one.childNodes].some(node => node.nodeType === 3 && node.data.trim())
    if (
      direct &&
      style.overflowX !== 'visible' &&
      one.scrollWidth > one.clientWidth + 1 &&
      style.textOverflow !== 'ellipsis' &&
      one.tagName !== 'INPUT'
    )
      found.push(`字被切掉、没有省略号 ${name(one)}`)
  }
  const panels = [
    '.st-top',
    '.st-strip',
    '.st-dock',
    '.st-bar',
    '.st-map',
    '.st-toasts > *',
    '.st-quick',
    '.st-agent',
    '.st-drawer',
    '.st-away',
    '.st-pen',
  ]
    .flatMap(selector => [...document.querySelectorAll(selector)])
    .filter(seen)
    .map(one => [one, one.getBoundingClientRect()])
  for (const [one, box] of panels)
    if (box.left < -0.5 || box.top < -0.5 || box.right > innerWidth + 0.5 || box.bottom > innerHeight + 0.5) found.push(`伸出窗口 ${name(one)}`)
  panels.forEach(([one, a], i) => {
    for (const [other, b] of panels.slice(i + 1)) {
      const wide = Math.min(a.right, b.right) - Math.max(a.left, b.left),
        tall = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
      if (wide > 0.5 && tall > 0.5) found.push(`叠在一起 ${name(one)} 和 ${name(other)}：${round(wide)}×${round(tall)}`)
    }
  })
  // What sits right over the dock keeps to its axis, wherever the dock has stepped to.
  const dock = [...document.querySelectorAll('.st-dock')].find(seen)
  if (dock)
    for (const one of document.querySelectorAll('.st-away, .st-toasts:not([data-window]) > *')) {
      const off = middle(one.getBoundingClientRect()).x - middle(dock.getBoundingClientRect()).x
      if (seen(one) && Math.abs(off) > 1) found.push(`和工具条不在一条中线上 ${name(one)} 差 ${round(off)}`)
    }
  return [...new Set(found)]
}
