// Runs in the page (`look` below sends it there, so it names nothing outside itself).
// For each window: how bright its ground is (0 black, 1 white), how many pieces of words and icons it
// holds, and those that do not stand out enough from what they lie on.
export function judge(windows) {
  const rgba = text => (text.match(/[\d.]+/g) || []).map(Number)
  const over = (top, under) => { const a = top[3] ?? 1; return [0, 1, 2].map(i => top[i] * a + under[i] * (1 - a)) }
  // Half transparent grounds laid over each other down to an opaque one.
  const groundOf = element => {
    const layers = []
    for (let at = element; at; at = at.parentElement) {
      const colour = rgba(getComputedStyle(at).backgroundColor)
      if (colour.length && (colour[3] ?? 1) > 0) layers.push(colour)
    }
    return layers.reverse().reduce((under, layer) => over(layer, under), [255, 255, 255])
  }
  const bright = colour => colour.map(v => v / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0)
  const ratio = (a, b) => { const [x, y] = [bright(a), bright(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05) }
  return windows.map(window => {
    const faint = []
    let count = 0
    for (const element of [window, ...window.querySelectorAll('*')]) {
      if (!element.getClientRects().length || element.closest(':disabled')) continue
      const icon = element.tagName.toLowerCase() === 'svg'
      if (element.closest('svg') && !icon) continue
      const style = getComputedStyle(element)
      if (style.visibility === 'hidden') continue
      const field = element.tagName === 'INPUT' && element.type !== 'checkbox'
      const own = [...element.childNodes].filter(node => node.nodeType === 3).map(node => node.textContent.trim()).join('')
      const hint = field && !element.value ? element.placeholder : ''
      if (!icon && !own && !(field && (element.value || hint))) continue
      const ground = groundOf(element)
      const colour = rgba(hint ? getComputedStyle(element, '::placeholder').color : style.color)
      const size = parseFloat(style.fontSize), heavy = Number(style.fontWeight) >= 700
      const need = icon || size >= 24 || (heavy && size >= 18.66) ? 3 : 4.5
      const got = ratio(over(colour, ground), ground)
      count++
      if (got < need) faint.push(`${icon ? `图标 ${element.getAttribute('class')}` : hint || own || element.value}：${got.toFixed(2)} < ${need}`)
    }
    return { ground: Number(bright(groundOf(window)).toFixed(3)), faint, count }
  })
}

// Finds the windows at `selector` and looks at them in one go. Found first and handed over after, a window the
// page put another in the place of meanwhile was looked at off the page, where nothing has a ground: white (#861).
export const look = (page, selector) => page.evaluate(`(${judge})([...document.querySelectorAll(${JSON.stringify(selector)})])`)
