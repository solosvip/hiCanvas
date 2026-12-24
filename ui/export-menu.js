import { createElement as h, useEffect, useState } from 'react'
import { useValue } from '@tldraw/state-react'
import { Check, ChevronDown, Download, FileCode, Film, Image } from 'lucide-react'
import { Icon, IconButton, Menu, MenuItem, unmasked } from './kit/index.js'
import { ANNOTATION_STATUS_TIME } from './annotation-buttons.js'
import { useDescribe, useUiText } from './language.js'

// Each format's icon, drawn as SVG as the old menu's are.
const icons = Object.freeze({ film: unmasked(Film), image: unmasked(Image), html: unmasked(FileCode) })
const tick = unmasked(Check), arrow = unmasked(Download), chevron = unmasked(ChevronDown)

// 导出 on the toolbar over a web page or film (#443), as the old one's on 2026-12-05: its icon, its
// name and a chevron, opening above it, from its start, a menu of `formats` (of 'film', 'image' and
// 'html', in that order: 导出为影片, 导出为图片, 导出为 HTML, each with its icon). A format chosen, the
// button is greyed and says 正在导出 (for a film, 正在渲染影片 and how far) until the export is done;
// then it shows a tick and 导出完成, green, for ANNOTATION_STATUS_TIME; or, orange, why it was not,
// which a box over it also says until the next try. Its hint says the same; `testId` names its button.
// Where what was exported still needs online addresses, its hint names them once it is done. The export
// is not the button's (#907): `exports` is the host's, which carries it on whether or not one shows;
// `start(id, format)` begins it, `of(id)` says how it goes, `watch(id)` that this button shows it and
// `clear(id)` that what it says at the end has been seen. `disabled` greys it while there is nothing
// to export (a slide set without pages).
export function ExportMenu({ id, formats, exports, testId, disabled = false }) {
  const text = useUiText().exportMenu, describe = useDescribe()
  const [open, setOpen] = useState(false)
  const job = useValue('export', () => exports.of(id), [exports, id])
  useEffect(() => exports.watch(id), [exports, id])
  const status = job?.status ?? 'idle'
  useEffect(() => {
    if (status !== 'sent') return undefined
    const timer = setTimeout(() => exports.clear(id), ANNOTATION_STATUS_TIME)
    return () => clearTimeout(timer)
  }, [status, exports, id])
  const start = format => {
    if (disabled || status === 'sending') return
    setOpen(false)
    exports.start(id, format)
  }
  const sending = job?.progress == null ? text.sending : text.rendering(Math.round(job.progress * 100))
  // Said when shown: the host's failure in the 界面语言 then (useDescribe).
  const failed = describe(job?.failure) || text.failed
  const done = job?.online?.length ? text.online(job.online) : text.sent
  const label = { sending, sent: done, error: failed }[status] ?? text.name
  const trigger = h(IconButton, {
    'data-testid': testId, 'data-status': status, className: 'ui-tool-labelled ui-export', label, tooltipSide: 'top',
    tabIndex: -1, disabled: disabled || status === 'sending',
  },
  h(Icon, { icon: status === 'sent' ? tick : arrow, strokeWidth: status === 'sent' ? 2.2 : undefined }),
  h('span', { className: 'ui-export-name' }, status === 'sending' ? sending : text.name),
  h('span', { className: 'ui-export-chevron' }, h(Icon, { icon: chevron, small: true })))
  return h('div', { className: 'ui-export-box' },
    h(Menu, {
      trigger, open, onOpenChange: setOpen, modal: false, side: 'top', align: 'start', className: 'ui-export-menu', 'aria-label': text.formats,
      disabled: disabled || status === 'sending',
    }, formats.map(format => h(MenuItem, { key: format, icon: icons[format], label: text[format], onSelect: () => start(format) }))),
    status === 'error' && h('div', { className: 'ui-export-failure', role: 'alert' }, failed))
}
