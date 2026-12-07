import { createElement as h, useEffect, useRef, useState } from 'react'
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
// button is greyed and says 正在导出 (for a film, 正在渲染影片 and how far) until `run(format,
// { onProgress, signal })` is done; then it shows a tick and 导出完成, green, for
// ANNOTATION_STATUS_TIME; or, orange, why it was not, which a box over it also says until the next
// try. Its hint says the same; `testId` names its button. It goes with what it exports: the toolbar
// draws it anew for another (its key), which stops what was running for the one before. `disabled`
// greys it while there is nothing to export (a slide set without pages). Where `run` answers with
// `online`, the online addresses what was exported still needs, its hint names them once it is done.
export function ExportMenu({ formats, run, testId, disabled = false }) {
  const text = useUiText().exportMenu, describe = useDescribe()
  const [open, setOpen] = useState(false), [status, setStatus] = useState('idle')
  const [progress, setProgress] = useState(null), [failure, setFailure] = useState(null), [notice, setNotice] = useState(null)
  const running = useRef(null)
  useEffect(() => () => running.current?.abort(), [])
  useEffect(() => {
    if (status !== 'sent') return undefined
    const timer = setTimeout(() => setStatus('idle'), ANNOTATION_STATUS_TIME)
    return () => clearTimeout(timer)
  }, [status])
  const start = async format => {
    if (disabled || status === 'sending') return
    const controller = new AbortController()
    running.current = controller
    setOpen(false); setStatus('sending'); setProgress(null); setFailure(null); setNotice(null)
    try {
      const done = await run(format, { onProgress: setProgress, signal: controller.signal })
      if (controller.signal.aborted) return
      if (done?.online?.length) setNotice(text.online(done.online))
      setStatus('sent')
    } catch (error) {
      if (controller.signal.aborted) return
      setFailure(error instanceof Error ? error : null)
      setStatus('error')
    } finally {
      if (running.current === controller) running.current = null
    }
  }
  const sending = progress === null ? text.sending : text.rendering(Math.round(progress * 100))
  // Said when shown: the host's failure in the 界面语言 then (useDescribe).
  const failed = describe(failure) || text.failed
  const label = { sending, sent: notice || text.sent, error: failed }[status] ?? text.name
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
