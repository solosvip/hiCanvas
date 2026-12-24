import { createElement as h, Fragment, forwardRef, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { DropdownMenu } from 'radix-ui'
import { Check, ChevronDown } from 'lucide-react'
import { colorPaint } from '../../renderer/geometry.js'
import { MenuSub, Tooltip } from '../kit/index.js'

// The studio's small parts. Icons are Lucide's, or this interface's own (icons.js), 1.5 pixels thick at any size: 14 in
// something small, 16 in menus and small buttons, 18 for the tools, 22 where there is nothing else.
const named = values => Object.fromEntries(Object.entries(values).map(([key, value]) => [key.replace(/-([a-z])/g, (_, c) => c.toUpperCase()), value]))
export function glyph(icon, size = 18, rest) {
  const thick = (1.5 * 24) / size
  if (!Array.isArray(icon)) return h(icon, { size, strokeWidth: thick, 'aria-hidden': true, focusable: false, ...rest })
  return h(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: thick,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      'aria-hidden': true,
      ...rest,
    },
    icon.map(([tag, values], i) => h(tag, { key: i, ...named(values) })),
  )
}

export const Button = forwardRef(function Button(
  { icon, label, keys, side = 'top', tip = true, size, tone, quiet, on, caret, busy, children, className, iconSize, ...rest },
  ref,
) {
  const worded = children != null && children !== false
  const button = h(
    'button',
    {
      type: 'button',
      draggable: false,
      ...rest,
      ref,
      className: className ? `st-btn ${className}` : 'st-btn',
      'aria-label': label,
      'data-words': worded || undefined,
      'data-size': size,
      'data-tone': tone,
      'data-quiet': quiet || undefined,
      'data-busy': busy || undefined,
      ...(on !== undefined && { 'aria-pressed': Boolean(on) }),
    },
    busy ? h('i', { className: 'st-spin', 'aria-hidden': true }) : icon && glyph(icon, iconSize ?? (size === 'small' ? 16 : 18)),
    children,
    caret && glyph(ChevronDown, 14, { className: 'st-caret' }),
  )
  if (!tip || !label || rest.disabled) return button
  return h(Tooltip, { content: h(Fragment, null, label, keys && h('span', { className: 'st-tip-keys' }, keys)), side }, button)
})

// A row of a menu: an icon, its name with a line under it, its keys or a tick.
export function Row({ icon, picture, label, note, keys, ticked, onPick, disabled, danger, stays, ...rest }) {
  return h(
    DropdownMenu.Item,
    {
      className: 'ui-menu-item',
      disabled,
      'data-danger': danger || undefined,
      onSelect: event => {
        if (stays) event.preventDefault()
        onPick?.(event)
      },
      ...rest,
    },
    icon && glyph(icon, 16),
    picture,
    h('span', { className: 'ui-menu-label' }, label, note && h('small', null, note)),
    ticked ? glyph(Check, 16, { className: 'st-tick' }) : keys && h('span', { className: 'st-keys' }, keys),
  )
}
export const Rows = ({ title, children, className }) =>
  h(
    'div',
    { className: className ? `ui-menu-group ${className}` : 'ui-menu-group', role: 'group', 'aria-label': title },
    title && h('div', { className: 'st-menu-title' }, title),
    children,
  )
export const SubMenu = ({ icon, label, children, disabled }) =>
  h(MenuSub, { label: h('span', { className: 'st-sub' }, icon && glyph(icon, 16), label), disabled }, children)

export function Segments({ label, options, value, onPick, role = 'radio' }) {
  const move = event => {
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key]
    if (!by) return
    event.preventDefault()
    const all = [...event.currentTarget.children],
      next = all[(all.indexOf(event.target) + by + all.length) % all.length]
    next.focus()
    next.click()
  }
  return h(
    'div',
    { className: 'st-segments', role: role === 'tab' ? 'tablist' : 'radiogroup', 'aria-label': label, onKeyDown: move },
    options.map(([id, name]) =>
      h(
        'button',
        {
          key: id,
          type: 'button',
          role,
          className: 'st-segment st-focus',
          tabIndex: id === value ? 0 : -1,
          [role === 'tab' ? 'aria-selected' : 'aria-checked']: id === value,
          onClick: () => onPick(id),
        },
        name,
      ),
    ),
  )
}
export const Switch = ({ label, on, onTurn }) =>
  h('button', {
    type: 'button',
    role: 'switch',
    className: 'st-switch st-focus',
    'aria-label': label,
    'aria-checked': Boolean(on),
    onClick: () => onTurn(!on),
  })
// Filled from where it rests: its middle when it goes both ways.
const share = (value, min, max) => ((value - min) / (max - min)) * 100
export const Slider = ({ label, value, min = 0, max = 100, rest = min < 0 ? 0 : min, step = 1, onMove, onDone }) =>
  h('input', {
    type: 'range',
    className: 'st-slider',
    'aria-label': label,
    value,
    min,
    max,
    step,
    style: { '--from': `${share(Math.min(value, rest), min, max)}%`, '--to': `${share(Math.max(value, rest), min, max)}%` },
    onChange: event => onMove(Number(event.target.value)),
    onPointerUp: () => onDone?.(),
    onKeyUp: () => onDone?.(),
    onDoubleClick: () => {
      onMove((min + max) / 2)
      onDone?.()
    },
  })

// A row of buttons the arrows move along, one stop of Tab for all: the one last on; to begin with, the one that is
// picked, or the first. What it returns goes on the row; `row` holds its element, where that is asked for as well.
export function useRow(selector = 'button:not(:disabled)', row = null) {
  const last = useRef(null),
    watch = useRef(null),
    own = useRef(null),
    held = row ?? own
  // Its own ones: a row in the row (the colours, the weights) is a stop for itself.
  const all = () =>
    [...(held.current?.querySelectorAll(selector) ?? [])].filter(
      one => one.offsetParent !== null && one.closest('[role="toolbar"], [role="radiogroup"]') === held.current,
    )
  const settle = () => {
    const list = all(),
      stop = list.includes(last.current) ? last.current : (list.find(one => one.getAttribute('aria-checked') === 'true') ?? list[0])
    for (const one of list) one.tabIndex = one === stop ? 0 : -1
  }
  const ref = useCallback(node => {
    watch.current?.disconnect()
    held.current = node
    if (!node) return
    watch.current = new MutationObserver(settle)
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
      const list = all(),
        at = list.indexOf(event.target.closest('button')),
        to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: list.length - 1 }[event.key]
      if (at < 0 || to === undefined || event.metaKey || event.altKey || event.ctrlKey) return
      event.preventDefault()
      event.stopPropagation()
      list[(to + list.length) % list.length].focus()
    },
  }
}

// A name edited in its place: Enter or leaving keeps it, Esc does not.
export function NameField({ value, onDone, className, label, hint }) {
  const field = useRef(null),
    done = useRef(false),
    [text, setText] = useState(value)
  // In a panel still on its way in, the field cannot have the keys yet: it asks again.
  useLayoutEffect(() => {
    let turn = 0,
      tries = 0
    const take = () => {
      field.current.focus()
      if (field.current.ownerDocument.activeElement === field.current) field.current.select()
      else if (tries++ < 40) turn = requestAnimationFrame(take)
    }
    take()
    return () => cancelAnimationFrame(turn)
  }, [])
  const end = keep => {
    if (done.current) return
    done.current = true
    onDone(keep && text.trim() && text.trim() !== value ? text.trim() : null)
  }
  return h('input', {
    ref: field,
    className,
    'aria-label': label,
    placeholder: hint,
    value: text,
    maxLength: 60,
    spellCheck: false,
    onChange: event => setText(event.target.value),
    onBlur: () => end(true),
    onKeyDown: event => {
      event.stopPropagation()
      if (event.nativeEvent.isComposing || event.keyCode === 229) return
      if (event.key === 'Enter') end(true)
      if (event.key === 'Escape') {
        event.preventDefault()
        end(false)
      }
    },
  })
}

// Last in a place that scrolls: tells the place where there is more beyond its edges, for them to fade there.
const watchEdges = mark => {
  const place = mark.parentElement,
    look = () => {
      const { scrollTop, scrollHeight, clientHeight } = place
      place.toggleAttribute('data-above', scrollTop > 2)
      place.toggleAttribute('data-below', scrollHeight - scrollTop - clientHeight > 2)
    },
    sizes = new ResizeObserver(look),
    rows = new MutationObserver(look)
  place.addEventListener('scroll', look, { passive: true })
  place.addEventListener('load', look, true)
  sizes.observe(place)
  rows.observe(place, { childList: true, subtree: true, characterData: true })
  return () => {
    place.removeEventListener('scroll', look)
    place.removeEventListener('load', look, true)
    sizes.disconnect()
    rows.disconnect()
  }
}
export const Edges = () => h('i', { ref: watchEdges, hidden: true })

// What a board looks like, small: its things as blocks in the colours they have there.
function dress({ type, src, color, fill }, theme) {
  if (src) return { backgroundImage: `url("${src}")` }
  const paint = colorPaint({ color }, theme)
  if (type === 'note') return { '--fill': paint.note }
  return type === 'geo' ? { '--paint': paint.stroke, '--fill': fill === 'none' ? undefined : (paint[fill] ?? paint.solid) } : {}
}
export function Look({ shapes, theme }) {
  if (!shapes.length) return h('span', { className: 'st-look', 'aria-hidden': true })
  const x = Math.min(...shapes.map(s => s.x)),
    y = Math.min(...shapes.map(s => s.y)),
    w = Math.max(...shapes.map(s => s.x + s.w)) - x,
    tall = Math.max(...shapes.map(s => s.y + s.h)) - y
  // The things keep the shape they have together, whatever the frame's is: the style sheet fits it in.
  return h(
    'span',
    { className: 'st-look', 'aria-hidden': true },
    h(
      'span',
      { className: 'st-look-all', style: { '--st-look-ratio': w / tall } },
      shapes
        .slice(0, 40)
        .map((s, i) =>
          h('i', {
            key: i,
            'data-type': s.type,
            'data-round': s.geo === 'ellipse' || undefined,
            style: {
              left: `${((s.x - x) / w) * 100}%`,
              top: `${((s.y - y) / tall) * 100}%`,
              width: `${(s.w / w) * 100}%`,
              height: `${(s.h / tall) * 100}%`,
              ...dress(s, theme),
            },
          }),
        ),
    ),
  )
}

// Runs once the place is there, and takes it down when it goes.
export function Place({ attach, ...rest }) {
  const ref = useRef(null)
  useEffect(() => {
    const made = attach(ref.current)
    return () => made?.unmount?.()
  }, [attach])
  return h('div', { ...rest, ref })
}
