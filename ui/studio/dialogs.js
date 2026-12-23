import { createElement as h, useState } from 'react'
import { useValue } from '@tldraw/state-react'
import { ArrowDownToLine, Copy, Images, PenLine, Plus, Search, SquarePlus, Trash2 } from 'lucide-react'
import { Export } from './export-dialog.js'
import { Button, Look, NameField, Segments } from './parts.js'
import { Settings } from './settings.js'
import { Shortcuts } from './shortcuts.js'
import { copyBoard, create, removeBoard } from './top-bar.js'
import { Window } from './window.js'
import { words } from './words.js'

// The windows over everything, one at a time: the pictures kept, the settings, the keys, all boards, output.
export function Dialogs({ studio, board }) {
  const { ui } = studio,
    open = useValue('dialog', () => ui.dialog.get(), [ui]),
    shut = () => {
      ui.dialog.set(null)
      setTimeout(() => studio.here()?.focus())
    }
  if (!open) return null
  const One = { library: Library, settings: Settings, shortcuts: Shortcuts, boards: Boards, export: Export }[open.name]
  return board && h(One, { key: open.name, studio, board, open, shut })
}

function Library({ studio, board, shut }) {
  const { host, toast } = studio,
    said = words.library,
    list = useValue('library', () => host.library.list.get(), [host]),
    [asked, setAsked] = useState(''),
    [which, setWhich] = useState('all')
  const shown = list.filter(
    one => (which === 'all' || (which === 'mine') === one.mine) && one.name.toLowerCase().includes(asked.trim().toLowerCase()),
  )
  const put = async one => {
    const size = Math.min(1, 400 / Math.max(one.w, one.h)),
      [place] = board.placesFor([{ anchor: null, w: Math.round(one.w * size), h: Math.round(one.h * size) }])
    shut()
    const id = await board.put({ ...one, mimeType: one.mimeType ?? 'image/jpeg' }, place, { name: one.name })
    board.choose(id)
    void board.reveal([id])
    toast({ tone: 'good', text: said.placed })
  }
  const remove = one => {
    const before = host.library.list.get()
    host.library.remove(one.id)
    toast({ text: said.removed, label: words.undo, action: () => host.library.restore(before) })
  }
  return h(
    Window,
    { studio, title: said.title, className: 'st-library', shut },
    h(
      'div',
      { className: 'st-library-tools' },
      h(
        'div',
        { className: 'st-find' },
        h(Search, { size: 14, strokeWidth: 2 }),
        h('input', {
          className: 'st-field',
          role: 'searchbox',
          placeholder: said.find,
          'aria-label': said.find,
          value: asked,
          onChange: event => setAsked(event.target.value),
        }),
      ),
      h(Segments, {
        label: said.title,
        options: [
          ['all', said.all],
          ['made', said.made],
          ['mine', said.mine],
        ],
        value: which,
        onPick: setWhich,
      }),
    ),
    shown.length
      ? h(
          'div',
          { className: 'st-library-grid' },
          shown.map(one =>
            h(
              'div',
              { key: one.id, className: 'st-kept' },
              h(
                'button',
                { type: 'button', className: 'st-kept-picture', 'aria-label': said.putNamed(one.name), onClick: () => put(one) },
                h('img', { src: one.src, alt: '', draggable: false, loading: 'lazy' }),
              ),
              h(
                'div',
                { className: 'st-kept-tools' },
                h(Button, { icon: SquarePlus, label: said.put, size: 'small', onClick: () => put(one) }),
                h(Button, { icon: ArrowDownToLine, label: said.download, size: 'small', onClick: () => studio.save(one.src, one.name) }),
                h(Button, { icon: Trash2, label: said.remove, size: 'small', tone: 'danger', onClick: () => remove(one) }),
              ),
              h('p', null, h('span', { className: 'st-cut', title: one.name }, one.name), h('span', null, words.ago(one.at))),
            ),
          ),
        )
      : h(
          'div',
          { className: 'st-none' },
          h(Images, { size: 24, strokeWidth: 1.6 }),
          h('b', null, asked || which !== 'all' ? said.missing : said.none),
          !asked && which === 'all' && h('span', null, said.noneHint),
        ),
  )
}

function Boards({ studio, board, shut }) {
  const { host } = studio,
    said = words.boardsDialog,
    list = useValue('all boards', () => host.boards.list.get(), [host]),
    [naming, setNaming] = useState(null)
  return h(
    Window,
    { studio, title: said.title, className: 'st-all-boards', shut },
    h(
      'div',
      { className: 'st-board-grid' },
      h(
        'div',
        null,
        h(
          'button',
          {
            type: 'button',
            className: 'st-board-new st-focus',
            onClick: () => {
              shut()
              void create(host)
            },
          },
          h(Plus, { size: 22, strokeWidth: 1.6 }),
          said.new,
        ),
      ),
      list.map(one => {
        const shapes = host.boards.look(one)
        return h(
          'div',
          { key: one.id, className: 'st-board-card', 'data-on': one.id === board.id || undefined },
          h(
            'button',
            {
              type: 'button',
              className: 'st-board-open',
              'aria-label': one.name.get(),
              onClick: () => {
                shut()
                void host.boards.open(one.id)
              },
            },
            h(Look, { shapes, theme: board.theme() }),
          ),
          h(
            'div',
            { className: 'st-board-words' },
            naming === one.id
              ? h(NameField, {
                  className: 'st-field',
                  label: said.rename,
                  value: one.name.get(),
                  onDone: name => {
                    if (name) one.name.set(name)
                    setNaming(null)
                  },
                })
              : h(
                  'div',
                  null,
                  h('b', { className: 'st-cut' }, h(Name, { board: one })),
                  h('small', null, `${one.id === board.id ? words.board.now : words.ago(one.at)} · ${said.items(shapes.length)}`),
                ),
            h(Button, { icon: PenLine, label: said.rename, size: 'small', quiet: true, onClick: () => setNaming(one.id) }),
            h(Button, {
              icon: Copy,
              label: said.copy,
              size: 'small',
              quiet: true,
              onClick: () => {
                shut()
                copyBoard(studio, one.id)
              },
            }),
            h(Button, { icon: Trash2, label: said.remove, size: 'small', quiet: true, onClick: () => removeBoard(studio, one) }),
          ),
        )
      }),
    ),
  )
}
const Name = ({ board }) => useValue('name', () => board.name.get(), [board])
