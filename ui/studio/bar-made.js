import { createElement as h, Fragment, useRef } from 'react'
import { Check, Download, ImageDown, Play, Replace, ScanText, TriangleAlert, Type } from 'lucide-react'
import { useAfterClose } from '../after-close.js'
import { useExportJob } from '../export-job.js'
import { Menu } from '../kit/index.js'
import { useDescribe, useUiText } from '../language.js'
import { annotationsOf, exportFormats } from '../media-parts.js'
import { usePageEdit } from '../page-edit.js'
import { followed, LinkRow, More, SendRow, line } from './bar-parts.js'
import { useStudioText } from './language.js'
import { Row, Rows } from './menu-parts.js'
import { Button } from './parts.js'

// The buttons of a video, a web page, a film and a slide set (#948), one part for each, without a bar
// around them: whoever stands them in a bar says what else is in it.

// 导出, its formats in a menu; then how it goes, said on the button, and why it could not be, beside it.
function Export({ id, kind, media, testId }) {
  const words = useUiText().exportMenu, describe = useDescribe()
  const { status, off, sending, failed, label, start } = useExportJob(id, media.exports, { words, describe })
  const icon = status === 'sent' ? Check : status === 'error' ? TriangleAlert : ImageDown
  return h(Fragment, null,
    h(Menu, {
      ...followed, align: 'start',
      trigger: h(Button, { icon, label, 'data-testid': testId, 'data-status': status, busy: status === 'sending', disabled: off },
        status === 'sending' ? sending : status === 'sent' ? words.sent : undefined),
    }, h(Rows, null, exportFormats(kind).map(format => h(Row, {
      key: format, label: words[format], 'data-testid': `bar.export-${format}`, onPick: () => start(format),
    })))),
    status === 'error' && h('span', { className: 'st-bar-alert', role: 'alert' }, failed))
}

// 改文字, and while the page's words are being written in place, 完成 alone.
function Words({ chosen, media }) {
  const words = useUiText().pageEdit, text = useStudioText().bar
  const { status, press, label } = usePageEdit(chosen, media, words)
  return h(Button, {
    icon: chosen.editing ? Check : Type, label: chosen.editing ? label : status === 'idle' ? text.rewrite : label,
    'data-testid': 'tool.cowart-html-draft-dom-edit', 'data-status': status, busy: status === 'saving', disabled: status === 'saving',
    onClick: press, ...(chosen.editing && { 'data-embed-action': 'finish-interaction', tone: 'brand', tip: false }),
  }, chosen.editing ? label : undefined)
}

// A web page's or a film's. A web page has 按标注修改 and 按标注生图 too, in 更多.
export function Page({ chosen, media }) {
  const text = useStudioText().bar
  if (chosen.editing) return h(Words, { chosen, media })
  const sends = annotationsOf(chosen.kind)
  return h(Fragment, null,
    h(Words, { chosen, media }),
    h(Export, { key: chosen.id, id: chosen.id, kind: chosen.kind, media, testId: `tool.cowart-export-html-${chosen.id}` }),
    sends.length > 0 && h(Fragment, null, line('more'),
      h(More, { label: text.more }, h(Rows, null, sends.map(kind => h(SendRow, { key: kind, kind, id: chosen.id, send: media.annotate }))))))
}

// A slide set's: 导出 and 演示 (there with no pages too, its show says how to add them; where nothing
// plays a show yet, not at all), and once it has pages, 按标注修改.
export function Slides({ chosen, media, onPresent }) {
  const text = useStudioText().bar
  return h(Fragment, null,
    chosen.pages > 0 && h(Export, { key: chosen.id, id: chosen.id, kind: 'slides', media, testId: `tool.cowart-export-slides-${chosen.id}` }),
    onPresent && h(Button, { icon: Play, label: text.present, tip: false, 'data-testid': 'tool.cowart-slides-present',
      onClick: () => onPresent(chosen.id) }, text.present),
    chosen.pages > 0 && h(Fragment, null, line('more'),
      h(More, { label: text.more }, h(Rows, null, annotationsOf('slides').map(kind => h(SendRow, { key: kind, kind, id: chosen.id, send: media.annotate }))))))
}

export function Video({ chosen, media, interaction, run, onError }) {
  const text = useStudioText().bar
  const opener = useRef(null), after = useAfterClose(opener, onError)
  return h(Fragment, null,
    h(Button, { icon: Replace, label: text.replaceVideo, 'data-testid': 'tool.video-replace', onClick: () => run(() => media.replace(chosen.id)) }),
    h(Button, {
      icon: Download, label: text.downloadVideo, disabled: !chosen.file, 'data-testid': 'tool.video-download',
      onClick: () => run(() => media.download(chosen.file)),
    }),
    h(Button, {
      icon: ScanText, label: text.alt, 'data-testid': 'tool.video-alt-text',
      onClick: () => run(() => interaction.imageAlt({ type: 'start', id: chosen.id })),
    }),
    line('more'),
    h(More, { label: text.more, opener, onCloseAutoFocus: after.onCloseAutoFocus }, h(LinkRow, { interaction, id: chosen.id, after })))
}
