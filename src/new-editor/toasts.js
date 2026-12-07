import { CircleX, Info } from 'lucide'
import { iconMarkup } from '../../renderer/icons.js'
import { react } from '@tldraw/state'
import { appWords } from '../app-language.js'

// Short notices at the bottom right of the window (#399), as the old app shows them. Seen in the
// old app on synthetic boards, 2026-12-04:
// - the newest is at the bottom, 8 apart; each slides in from the right in about 0.2 s;
// - one not kept open goes 4 s after it is shown; one kept open stays until 「关闭」, which takes it
//   away at once;
// - the same notice shown again is replaced where it is, and its 4 s start again.
// What differs from it (feature list, H33): its time stops only while the pointer or the keyboard
// is on the notice itself; the old one's stops wherever the pointer is in the window.
export const TOAST_TIME = 4000
const icons = { info: iconMarkup(Info), error: iconMarkup(CircleX) }

// `list` is the element the notices go into; `language()` the 界面语言 the words are in, followed as
// it changes. Returns show({ id, title, description, severity, keepOpen }), remove(id) and dispose(): a
// title or description is its words, or how to say them, `(words, language)` with the app's table of
// the language (app-language.js). The list is read out as soon as a notice comes or changes,
// urgently, as the old app's are; the notices stay plain list items.
export function createToasts(list, { language = () => 'zh-cn', setTimer = setTimeout, clearTimer = clearTimeout, now = Date.now } = {}) {
  const document = list.ownerDocument, shown = new Map()
  const say = words => typeof words === 'function' ? words(appWords(language()), language()) : words
  list.setAttribute('aria-live', 'assertive')
  const part = (tag, className, text) => {
    const element = document.createElement(tag)
    element.className = className
    if (text !== undefined) element.textContent = text
    return element
  }
  // A notice taken away hears nothing more: its element still gets the focus it loses as it
  // goes, and a new notice may have its id by then.
  const current = toast => shown.get(toast.id) === toast
  function drop(toast) {
    clearTimer(toast.timer)
    shown.delete(toast.id)
    toast.element.remove()
  }
  // Counts down what is left of its time; stops while the pointer or the keyboard is on it.
  function run(toast) {
    clearTimer(toast.timer)
    toast.timer = null
    if (!current(toast) || toast.keepOpen || toast.held.size) return
    toast.started = now()
    toast.timer = setTimer(() => drop(toast), toast.left)
  }
  function hold(toast, reason) {
    if (toast.timer) toast.left = Math.max(0, toast.left - (now() - toast.started))
    toast.held.add(reason)
    run(toast)
  }
  function release(toast, reason) {
    toast.held.delete(reason)
    run(toast)
  }
  function build(toast) {
    const element = part('li', 'hicanvas-toast'), icon = part('span', 'hicanvas-toast-icon')
    const text = part('div', 'hicanvas-toast-text'), close = part('button', 'hicanvas-toast-close')
    icon.setAttribute('aria-hidden', 'true')
    close.type = 'button'
    close.addEventListener('click', () => drop(toast))
    element.addEventListener('pointerenter', () => hold(toast, 'pointer'))
    element.addEventListener('pointerleave', () => release(toast, 'pointer'))
    element.addEventListener('focusin', () => hold(toast, 'focus'))
    element.addEventListener('focusout', () => release(toast, 'focus'))
    element.append(icon, text, close)
    Object.assign(toast, { element, icon, text, close })
    return element
  }
  // Only the icon and the words change: 「关闭」 stays put, keeping the keyboard if it is on it.
  function fill(toast) {
    const { title, description, severity } = toast.words, said = say(description)
    toast.icon.innerHTML = icons[severity] ?? icons.info
    toast.text.replaceChildren(part('p', 'hicanvas-toast-title', say(title)))
    if (said) toast.text.append(part('p', 'hicanvas-toast-description', said))
    toast.element.dataset.severity = severity
    toast.close.textContent = appWords(language()).editor.close
  }
  // Said again in the new language where each is: the time left and the keyboard on 「关闭」 stay as they are.
  const stopRelabelling = react('short notices language', () => { language(); for (const toast of shown.values()) fill(toast) })
  function show({ id, title, description = '', severity = 'info', keepOpen = false }) {
    let toast = shown.get(id)
    if (!toast) {
      toast = { id, held: new Set(), timer: null }
      shown.set(id, toast)
      list.append(build(toast))
    }
    Object.assign(toast, { keepOpen, left: TOAST_TIME, words: { title, description, severity } })
    fill(toast)
    run(toast)
  }
  return {
    show,
    remove(id) { if (shown.has(id)) drop(shown.get(id)) },
    dispose() { stopRelabelling(); for (const toast of [...shown.values()]) drop(toast) },
  }
}
