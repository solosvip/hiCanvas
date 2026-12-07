import { createElement as h, useEffect, useRef } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { useOpenList } from './model-select.js'
import { useUiText } from './language.js'

// The old one's choices, its chevron and its tick, at their sizes.
const modes = ['3', '5', '10', 'custom']
const chevron = { size: 14, strokeWidth: 2, 'aria-hidden': true }
const tick = { size: 14, strokeWidth: 2.25, 'aria-hidden': true }

// How many pages an empty AI slide set's panel asks for (#447 part 3), as the old one's
// (src/editor/SlidesGenerationPanel.jsx, read 2026-12-06): 5 to start with, again whenever a set is
// chosen. `mode` is '3', '5', '10' or 'custom', `custom` what is written in the field 自定义 adds.
export const freshPages = Object.freeze({ mode: '5', custom: '5' })

// The number sent: the one chosen, or the one written, rounded and brought into 1 to 50 (1 for one it
// cannot read).
export function pageCount({ mode, custom }) {
  if (mode !== 'custom') return Number(mode)
  const written = Math.round(Number(custom))
  return Math.min(50, Math.max(1, Number.isFinite(written) ? written : 1))
}

// A button saying 页数 and the number, opening the list above it (useOpenList: a press elsewhere or Esc
// shuts it), the one chosen ticked; with 自定义 a field beside it, which takes the focus with what is in
// it chosen, so a number written replaces it. `onChange(pages)` with the next; `disabled` while sending.
export function SlidesPages({ pages, onChange, disabled }) {
  const text = useUiText().generationPanel.slides
  const { open, setOpen, root } = useOpenList()
  const field = useRef(null)
  const custom = pages.mode === 'custom'
  const named = mode => mode === 'custom' ? text.custom : text.count(mode)
  useEffect(() => {
    if (!custom) return
    field.current?.focus()
    field.current?.select()
  }, [custom])
  return [
    h('div', { key: 'list', className: 'ui-gen-pages', ref: root },
      h('button', {
        type: 'button', className: 'ui-gen-pages-trigger', 'aria-haspopup': 'listbox', 'aria-expanded': open, disabled,
        onClick: () => setOpen(was => !was),
      }, h('span', { className: 'ui-gen-pages-label' }, text.pages), h('span', null, named(pages.mode)), h(ChevronDown, chevron)),
      open && h('div', { className: 'ui-gen-pages-menu', role: 'listbox', 'aria-label': text.pagesName },
        modes.map(mode => h('button', {
          key: mode, type: 'button', role: 'option', 'aria-selected': mode === pages.mode, className: 'ui-gen-pages-option',
          onClick: () => { onChange({ ...pages, mode }); setOpen(false) },
        }, h(Check, { ...tick, className: mode === pages.mode ? 'ui-gen-ticked' : undefined }), h('span', null, named(mode)))))),
    custom && h('input', {
      key: 'field', ref: field, className: 'ui-gen-pages-field', type: 'number', inputMode: 'numeric', min: 1, max: 50,
      'aria-label': text.customName, disabled, value: pages.custom, onChange: event => onChange({ ...pages, custom: event.target.value }),
    }),
  ]
}
