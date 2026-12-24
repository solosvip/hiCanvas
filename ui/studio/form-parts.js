import { createElement as h, useLayoutEffect, useRef, useState } from 'react'

// A choice of a few, side by side: the arrows move it.
export function Segments({ label, options, value, onPick }) {
  const move = event => {
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key]
    if (!by) return
    event.preventDefault()
    const all = [...event.currentTarget.children], next = all[(all.indexOf(event.target) + by + all.length) % all.length]
    next.focus()
    next.click()
  }
  return h('div', { className: 'st-segments', role: 'radiogroup', 'aria-label': label, onKeyDown: move }, options.map(([id, name, lang]) => h('button', {
    key: id, type: 'button', role: 'radio', className: 'st-segment st-focus', lang, tabIndex: id === value ? 0 : -1, 'aria-checked': id === value,
    onClick: () => onPick(id),
  }, name)))
}

export const Switch = ({ label, on, onTurn }) => h('button', {
  type: 'button', role: 'switch', className: 'st-switch st-focus', 'aria-label': label, 'aria-checked': Boolean(on), onClick: () => onTurn(!on),
})

// A name edited in its place: Enter or leaving it keeps what is written, Esc does not. `onDone(name, byKey)` hears the
// new name, or null when it stays as it was, and whether a key ended it: then nothing has the keys.
const tries = 40
export function NameField({ value, onDone, className, label }) {
  const field = useRef(null), done = useRef(false), [text, setText] = useState(value)
  // In a window still on its way in it cannot have the keys yet: it asks again.
  useLayoutEffect(() => {
    const node = field.current, { document, requestAnimationFrame, cancelAnimationFrame } = node.ownerDocument.defaultView
    let turn = 0, asked = 0
    const take = () => {
      node.focus()
      if (document.activeElement === node) node.select()
      else if (asked++ < tries) turn = requestAnimationFrame(take)
    }
    take()
    return () => cancelAnimationFrame(turn)
  }, [])
  const end = (keep, byKey) => {
    if (done.current) return
    done.current = true
    onDone(keep && text.trim() && text.trim() !== value ? text.trim() : null, byKey)
  }
  return h('input', {
    ref: field, className, 'aria-label': label, value: text, maxLength: 100, spellCheck: false, 'data-own-escape': true,
    onChange: event => setText(event.target.value),
    onBlur: () => end(true, false),
    onKeyDown: event => {
      event.stopPropagation()
      // The keys that write Chinese are not ours.
      if (event.nativeEvent.isComposing || event.keyCode === 229) return
      if (event.key === 'Enter') end(true, true)
      if (event.key !== 'Escape') return
      event.preventDefault()
      end(false, true)
    },
  })
}
