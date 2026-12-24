import { createElement as h, Fragment, forwardRef, useCallback, useRef } from 'react'
import { ChevronDown } from 'lucide-react'
import { Tooltip, shortcutKeys } from '../kit/index.js'

// The studio's small parts. Icons are Lucide's, or the canvas's own (renderer/icons.js), 1.5 pixels
// thick at any size: 14 in something small, 16 in menus and small buttons, 18 for the tools.
const named = values => Object.fromEntries(Object.entries(values).map(([key, value]) => [key.replace(/-([a-z])/g, (_, c) => c.toUpperCase()), value]))
export function glyph(icon, size = 18, rest) {
  const thick = (1.5 * 24) / size
  if (!Array.isArray(icon)) return h(icon, { size, strokeWidth: thick, 'aria-hidden': true, focusable: false, ...rest })
  return h('svg', {
    width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: thick,
    strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, focusable: false, ...rest,
  }, icon.map(([tag, values], i) => h(tag, { key: i, ...named(values) })))
}

// The marks of a key as the studio writes them, close together, the minus as a minus sign.
export const keyText = shortcut => shortcutKeys(shortcut).join('').replace('-', '−')

// A button with an icon or words; its name (and key) in a hint over it. `tone`: brand for what a window is for, line for
// what stands beside it, danger for what takes something away; `busy` while what it does is being done.
export const Button = forwardRef(function Button({
  icon, label, keys, side = 'top', tip = true, size, tone, quiet, on, busy, children, className, ...rest
}, ref) {
  const worded = children != null && children !== false
  const button = h('button', {
    type: 'button', draggable: false, ...rest, ref, className: className ? `st-btn ${className}` : 'st-btn', 'aria-label': rest['aria-label'] ?? label,
    'data-words': worded || undefined, 'data-size': size, 'data-tone': tone, 'data-quiet': quiet || undefined, 'aria-busy': busy || undefined,
    ...(on !== undefined && { 'aria-pressed': Boolean(on) }),
  }, busy ? h('span', { className: 'st-spin', 'aria-hidden': true }) : icon && glyph(icon, size === 'small' ? 16 : 18), children)
  if (!tip) return button
  return h(Tooltip, { content: h(Fragment, null, label, keys && h('span', { className: 'st-tip-keys' }, keys)), side }, button)
})
export const caret = () => glyph(ChevronDown, 14, { className: 'st-caret' })

// A row of buttons the arrows move along, one stop of Tab for all: the one last on; to begin with,
// the one that is picked, or the first. What it returns goes on the row; `row` holds its element,
// where that is asked for as well.
export function useRow(row = null) {
  const last = useRef(null), watch = useRef(null), own = useRef(null), held = row ?? own
  // Its own ones: a row in the row (the colours, the weights) is a stop for itself, and what has come
  // up over a button has the arrows to itself.
  const all = () => [...(held.current?.querySelectorAll('button:not(:disabled)') ?? [])]
    .filter(one => one.offsetParent !== null && one.closest('[role="toolbar"], [role="radiogroup"], [role="menu"]') === held.current)
  const settle = () => {
    const list = all()
    const stop = list.includes(last.current) ? last.current : (list.find(one => one.getAttribute('aria-checked') === 'true') ?? list[0])
    for (const one of list) one.tabIndex = one === stop ? 0 : -1
  }
  const ref = useCallback(node => {
    watch.current?.disconnect()
    held.current = node
    if (!node) return
    watch.current = new node.ownerDocument.defaultView.MutationObserver(settle)
    watch.current.observe(node, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'aria-checked'] })
    settle()
  }, [])
  return {
    ref,
    onFocus: event => {
      const one = event.target.closest('button')
      if (!all().includes(one)) return
      last.current = one
      settle()
    },
    onKeyDown: event => {
      const list = all(), at = list.indexOf(event.target.closest('button'))
      const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: list.length - 1 }[event.key]
      if (at < 0 || to === undefined || event.metaKey || event.altKey || event.ctrlKey) return
      event.preventDefault()
      event.stopPropagation()
      list[(to + list.length) % list.length].focus()
    },
  }
}
