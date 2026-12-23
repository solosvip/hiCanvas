import { createElement as h, Fragment, useEffect, useRef } from 'react'
import { useValue } from '@tldraw/state-react'
import {
  ArrowDownToLine,
  BringToFront,
  ClipboardPaste,
  Copy,
  CopyPlus,
  Eye,
  Frame,
  Fullscreen,
  Group,
  Image,
  ImageDown,
  ImageUp,
  Lock,
  LockOpen,
  MessageCircle,
  PenLine,
  Scissors,
  SquareDashedMousePointer,
  StickyNote,
  Trash2,
  Type,
  Ungroup,
} from 'lucide-react'
import { ContextMenu } from '../kit/index.js'
import { AiImage, Spark } from './icons.js'
import { Row, Rows, SubMenu } from './parts.js'
import { words } from './words.js'

const said = words.menuBoard,
  all = words.menu
const orders = [
  ['reorder-front', said.front, ']'],
  ['reorder-forward', said.forward, '⌥]'],
  ['reorder-backward', said.backward, '⌥['],
  ['reorder-back', said.back, '['],
]

// The menu of a right press, by what is chosen; a row runs once the menu has shut and the board has the keys.
export function BoardMenu({ studio, board }) {
  const { interaction } = board,
    next = useRef(null)
  const now = JSON.parse(
    useValue(
      'board menu',
      () => {
        const menu = interaction.getContextMenu()
        if (!menu) return 'null'
        const { selectedIds: ids, hasContent } = interaction.state.get(),
          one = ids.length === 1 ? board.kind(ids[0]) : null
        const can = ['cut', 'copy', 'duplicate', 'delete', 'group', 'toggle-lock', ...orders.map(([id]) => id)].filter(id =>
          interaction.canRunAction(id),
        )
        return JSON.stringify({
          at: menu.point,
          keys: menu.keys,
          ids,
          can,
          hasContent,
          one,
          ungroup: interaction.groupingAction() === 'ungroup',
          pictures: ids.flatMap(id => (board.picture(id) ? [id] : [])),
        })
      },
      [interaction],
    ),
  )
  const then = run => () => {
      next.current = run
    },
    act = id => then(() => studio.act(id)),
    can = id => now.can.includes(id)
  const shut = () => {
    interaction.closeContextMenu(next.current ? { running: true } : undefined)
  }
  const finish = () => {
    const run = next.current
    next.current = null
    if (run) {
      run()
      interaction.closeContextMenu()
    }
  }
  return h(
    'div',
    { className: 'st-context' },
    h(
      ContextMenu,
      {
        at: now?.at ?? null,
        keys: now?.keys,
        className: 'st-at-point',
        onOpenChange: open => {
          if (!open) shut()
        },
        onCloseAutoFocus: finish,
      },
      now &&
        h(
          Fragment,
          null,
          now.ids.length > 0 &&
            h(
              Fragment,
              null,
              now.pictures.length > 0 &&
                !now.one?.locked &&
                h(
                  Rows,
                  null,
                  h(Row, { icon: MessageCircle, label: said.ask, onPick: then(() => studio.askAbout(now.pictures)) }),
                  now.pictures.length === 1 &&
                    h(Row, { icon: Spark, label: words.quick.label, keys: 'Tab', onPick: then(() => studio.openQuick(now.pictures[0])) }),
                ),
              h(
                Rows,
                null,
                can('cut') && h(Row, { icon: Scissors, label: all.cut, keys: '⌘X', onPick: act('cut') }),
                can('copy') && h(Row, { icon: Copy, label: all.copyShapes, keys: '⌘C', onPick: act('copy') }),
                h(Row, { icon: ClipboardPaste, label: all.paste, keys: '⌘V', onPick: act('paste') }),
                can('duplicate') && h(Row, { icon: CopyPlus, label: all.duplicate, keys: '⌘D', onPick: act('duplicate') }),
              ),
              h(
                Rows,
                null,
                orders.some(([id]) => can(id)) &&
                  h(
                    SubMenu,
                    { icon: BringToFront, label: said.order },
                    h(
                      Rows,
                      null,
                      orders.map(([id, name, keys]) => h(Row, { key: id, label: name, keys, disabled: !can(id), onPick: act(id) })),
                    ),
                  ),
                now.ungroup
                  ? h(Row, { icon: Ungroup, label: words.bar.ungroup, keys: '⌘⇧G', onPick: act('ungroup') })
                  : can('group') && h(Row, { icon: Group, label: words.bar.group, keys: '⌘G', onPick: act('group') }),
                now.one &&
                  h(Row, {
                    icon: PenLine,
                    label: said.rename,
                    onPick: then(() => {
                      studio.ui.layers.set(true)
                      studio.ui.tab.set('layers')
                      setTimeout(() => studio.ui.renaming.set(now.ids[0]), 60)
                    }),
                  }),
                now.one && !now.one.locked && h(Row, { icon: Eye, label: words.drawer.hide, onPick: then(() => board.toggleHidden(now.ids[0])) }),
                can('toggle-lock') &&
                  h(Row, {
                    icon: now.one?.locked ? LockOpen : Lock,
                    label: now.one?.locked ? words.drawer.unlock : words.drawer.lock,
                    keys: '⇧L',
                    onPick: act('toggle-lock'),
                  }),
              ),
              h(
                Rows,
                null,
                h(Row, { icon: Image, label: said.copyAs, keys: '⌘⇧C', onPick: act('copy-as-png') }),
                h(Row, { icon: ImageDown, label: `${said.export}…`, onPick: then(() => studio.ui.dialog.set({ name: 'export', what: 'chosen' })) }),
                now.pictures.length === 1 &&
                  h(Row, {
                    icon: ArrowDownToLine,
                    label: words.bar.download,
                    onPick: then(() => {
                      const picture = board.picture(now.pictures[0])
                      void studio.save(picture.src, picture.name)
                    }),
                  }),
              ),
              can('delete') && h(Rows, null, h(Row, { icon: Trash2, label: all.remove, keys: '⌫', danger: true, onPick: act('delete') })),
            ),
          !now.ids.length &&
            h(
              Fragment,
              null,
              h(
                Rows,
                null,
                h(Row, { icon: ClipboardPaste, label: all.paste, keys: '⌘V', onPick: act('paste') }),
                h(Row, { icon: ImageUp, label: words.tool.picture, keys: '⌘U', onPick: then(() => board.choosePictures()) }),
              ),
              now.hasContent &&
                h(
                  Rows,
                  null,
                  h(Row, { icon: SquareDashedMousePointer, label: all.all, keys: '⌘A', onPick: then(() => interaction.select('all')) }),
                  h(Row, { icon: Fullscreen, label: all.fit, keys: '⇧1', onPick: then(() => board.navigate('fit-all')) }),
                  h(Row, { icon: ImageDown, label: `${said.export}…`, onPick: then(() => studio.ui.dialog.set({ name: 'export', what: 'all' })) }),
                ),
            ),
        ),
    ),
  )
}

// Two presses on empty board: what may be put there. The second is taken before the editing layer makes words of it.
function useBlankPresses({ ui }, board) {
  useEffect(() => {
    const { canvas, interaction } = board,
      around = canvas.parentElement,
      view = canvas.ownerDocument.defaultView,
      last = { at: 0, x: 0, y: 0 },
      on = { capture: true }
    const press = event => {
      const box = canvas.getBoundingClientRect(),
        x = event.clientX - box.left,
        y = event.clientY - box.top,
        { toolId, mode, textEditing, croppingId } = interaction.state.get()
      const plain = !event.button && !event.shiftKey && !event.metaKey && !event.ctrlKey && !event.altKey && event.target.closest?.('.st-canvas'),
        ready = toolId === 'select' && mode === 'idle' && !textEditing && !croppingId && !ui.marking.get()
      const blank = plain && ready && board.nothingAt({ x, y }),
        again = blank && event.timeStamp - last.at <= 400 && Math.hypot(x - last.x, y - last.y) < 16
      Object.assign(last, { at: blank && !again ? event.timeStamp : 0, x, y })
      if (!again) return
      event.preventDefault()
      event.stopImmediatePropagation()
      view.addEventListener(
        'pointerup',
        up => {
          up.stopImmediatePropagation()
          ui.create.set({ x, y })
        },
        { capture: true, once: true },
      )
    }
    around.addEventListener('pointerdown', press, on)
    return () => around.removeEventListener('pointerdown', press, on)
  }, [ui, board])
}
export function CreateMenu({ studio, board }) {
  useBlankPresses(studio, board)
  const { ui } = studio,
    at = useValue('create menu', () => ui.create.get(), [ui]),
    next = useRef(null),
    text = words.create,
    page = at && board.toPage(at)
  const make = (kind, extra) => () => {
    next.current = () => board.makeAt(kind, page, extra)
  }
  const rows = [
    [Type, text.text, 'T', make('text')],
    [
      ImageUp,
      text.picture,
      '⌘U',
      () => {
        next.current = () => board.choosePictures(at)
      },
    ],
    [AiImage, text.ai, 'A', make('ai-image')],
    [Frame, text.frame, 'F', make('frame')],
    [StickyNote, text.note, 'N', make('note')],
  ]
  return h(
    'div',
    { className: 'st-context' },
    h(
      ContextMenu,
      {
        at,
        className: 'st-at-point',
        onOpenChange: open => {
          if (!open) ui.create.set(null)
        },
        onCloseAutoFocus: () => {
          const run = next.current
          next.current = null
          run?.()
        },
      },
      at &&
        h(
          Fragment,
          null,
          h(
            Rows,
            { title: text.label },
            rows.map(([icon, label, keys, onPick]) => h(Row, { key: label, icon, label, keys, onPick })),
          ),
          h(
            Rows,
            null,
            h(Row, {
              icon: ClipboardPaste,
              label: text.paste,
              keys: '⌘V',
              onPick: () => {
                next.current = () => board.interaction.runAction('paste')
              },
            }),
          ),
        ),
    ),
  )
}
