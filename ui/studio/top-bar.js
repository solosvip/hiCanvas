import { createElement as h, Fragment, useState } from 'react'
import { useValue } from '@tldraw/state-react'
import {
  ChevronDown,
  Copy,
  Download,
  Grid3x3,
  Images,
  Keyboard,
  LayoutGrid,
  Magnet,
  Map,
  Monitor,
  Moon,
  PenLine,
  Plus,
  Settings,
  SlidersHorizontal,
  Sun,
} from 'lucide-react'
import { Menu } from '../kit/index.js'
import { Button, Look, NameField, Row, Rows, SubMenu } from './parts.js'
import { words } from './words.js'

const said = words.menu
const themes = [
  ['light', Sun],
  ['dark', Moon],
  ['system', Monitor],
]

// The mark of the product and all its settings, the board's name, and the way to the other boards.
export function TopBar({ studio, board, logo }) {
  return h(
    'header',
    { className: 'st-top st-glass' },
    h(MainMenu, { studio, board, logo }),
    board && h(Fragment, null, h(Title, { studio, board }), h(BoardsMenu, { studio, board })),
  )
}

function MainMenu({ studio, board, logo }) {
  const { host, ui } = studio,
    interaction = board?.interaction
  const now = JSON.parse(
    useValue(
      'menu state',
      () => {
        if (!interaction) return '{}'
        const { themePreference, hasContent, selectedIds, camera } = interaction.state.get(),
          { grid, snapMode } = interaction.getPreferences()
        return JSON.stringify({
          theme: themePreference,
          hasContent,
          chosen: selectedIds.length,
          zoomed: camera.z !== 1,
          grid,
          snap: snapMode,
          undo: interaction.canUndo(),
          redo: interaction.canRedo(),
          map: ui.map.get(),
        })
      },
      [interaction, ui],
    ),
  )
  const run = id => () => studio.act(id),
    go = action => () => board.navigate(action),
    open = (name, tab) => () => ui.dialog.set({ name, tab })
  return h(
    Menu,
    {
      trigger: h(
        Button,
        { className: 'st-brand', label: words.brand.menu, side: 'bottom', disabled: !board },
        h('img', { src: logo, alt: '', draggable: false }),
        h(ChevronDown, { className: 'st-caret', size: 14, strokeWidth: 2.4 }),
      ),
      align: 'start',
    },
    h(
      Rows,
      null,
      h(Row, { icon: LayoutGrid, label: said.boards, onPick: open('boards') }),
      h(Row, { icon: Plus, label: said.create, onPick: () => create(host) }),
      h(Row, { icon: Copy, label: said.copy, onPick: () => copyBoard(studio, board.id) }),
    ),
    h(
      Rows,
      null,
      h(Row, { icon: Images, label: said.library, onPick: open('library') }),
      h(Row, { icon: SlidersHorizontal, label: said.models, onPick: open('settings', 'models') }),
      h(Row, { icon: Download, label: said.export, keys: '⌘⇧E', disabled: !now.hasContent, onPick: open('export') }),
    ),
    h(
      Rows,
      null,
      h(
        SubMenu,
        { icon: PenLine, label: said.edit },
        h(
          Rows,
          null,
          h(Row, { label: said.undo, keys: '⌘Z', disabled: !now.undo, onPick: () => interaction.undo() }),
          h(Row, { label: said.redo, keys: '⌘⇧Z', disabled: !now.redo, onPick: () => interaction.redo() }),
        ),
        h(
          Rows,
          null,
          h(Row, { label: said.cut, keys: '⌘X', disabled: !now.chosen, onPick: run('cut') }),
          h(Row, { label: said.copyShapes, keys: '⌘C', disabled: !now.chosen, onPick: run('copy') }),
          h(Row, { label: said.paste, keys: '⌘V', onPick: run('paste') }),
          h(Row, { label: said.duplicate, keys: '⌘D', disabled: !now.chosen, onPick: run('duplicate') }),
        ),
        h(
          Rows,
          null,
          h(Row, { label: said.all, keys: '⌘A', disabled: !now.hasContent, onPick: () => interaction.select('all') }),
          h(Row, { label: said.remove, keys: '⌫', danger: true, disabled: !now.chosen, onPick: run('delete') }),
        ),
      ),
      h(
        SubMenu,
        { icon: Grid3x3, label: said.view },
        h(
          Rows,
          null,
          h(Row, { label: said.zoomIn, keys: '⌘+', stays: true, onPick: go('zoom-in') }),
          h(Row, { label: said.zoomOut, keys: '⌘−', stays: true, onPick: go('zoom-out') }),
          h(Row, { label: said.reset, keys: '⇧0', disabled: !now.zoomed, onPick: go('reset-zoom') }),
          h(Row, { label: said.fit, keys: '⇧1', disabled: !now.hasContent, onPick: go('fit-all') }),
          h(Row, { label: said.fitChosen, keys: '⇧2', disabled: !now.chosen, onPick: go('fit-selection') }),
        ),
        h(
          Rows,
          null,
          h(Row, {
            icon: Grid3x3,
            label: said.grid,
            keys: "⌘'",
            ticked: now.grid,
            stays: true,
            onPick: () => host.setPreferences({ grid: !now.grid }),
          }),
          h(Row, { icon: Magnet, label: said.snap, ticked: now.snap, stays: true, onPick: () => host.setPreferences({ snapMode: !now.snap }) }),
          h(Row, { icon: Map, label: said.map, ticked: now.map, stays: true, onPick: () => ui.map.turn() }),
        ),
      ),
      h(
        SubMenu,
        { icon: Sun, label: said.theme },
        h(
          Rows,
          null,
          themes.map(([id, icon]) =>
            h(Row, { key: id, icon, label: said[id], ticked: now.theme === id, stays: true, onPick: () => host.setTheme(id) }),
          ),
        ),
      ),
    ),
    h(
      Rows,
      null,
      h(Row, { icon: Settings, label: said.settings, keys: '⌘,', onPick: open('settings', 'general') }),
      h(Row, { icon: Keyboard, label: said.shortcuts, keys: '?', onPick: open('shortcuts') }),
    ),
  )
}
export const create = host => host.boards.open(host.boards.start().id)
export const copyBoard = (studio, id) => {
  const made = studio.host.boards.copy(id)
  void studio.host.boards.open(made.id)
  studio.toast({ tone: 'good', text: words.board.copied })
}
export function removeBoard(studio, board) {
  const { boards } = studio.host
  if (boards.list.get().length < 2) {
    studio.toast({ text: words.board.last })
    return
  }
  const now = studio.here()?.id === board.id
  boards.remove(board.id)
  if (now) void boards.open(boards.list.get()[0].id)
  studio.toast({
    text: words.board.removed(board.name.get()),
    label: words.board.undo,
    action: () => {
      boards.putBack(board)
      if (now) void boards.open(board.id)
    },
  })
}

function Title({ board }) {
  const [editing, setEditing] = useState(false),
    name = useValue('board name', () => board.name.get(), [board])
  if (!editing)
    return h(
      Button,
      { className: 'st-title', label: words.board.rename, side: 'bottom', onClick: () => setEditing(true) },
      h('span', { className: 'st-cut' }, name),
    )
  return h(
    'span',
    { className: 'st-title-edit' },
    h('span', { 'aria-hidden': true }, `${name}    `),
    h(NameField, {
      className: 'st-title-input',
      label: words.board.rename,
      value: name,
      onDone: next => {
        if (next) board.name.set(next)
        setEditing(false)
        board.focus()
      },
    }),
  )
}
function BoardsMenu({ studio, board }) {
  const { host, ui } = studio,
    list = useValue('boards', () => host.boards.list.get(), [host])
  return h(
    Menu,
    {
      className: 'st-boards',
      align: 'start',
      trigger: h(Button, { icon: ChevronDown, iconSize: 16, label: words.board.switch, side: 'bottom', size: 'small', quiet: true }),
    },
    h(
      Rows,
      { title: words.board.recent },
      list
        .slice(0, 5)
        .map(one =>
          h(Row, {
            key: one.id,
            className: 'ui-menu-item st-board-row',
            picture: h(Look, { shapes: host.boards.look(one) }),
            label: one.name.get(),
            note: one.id === board.id ? words.board.now : words.ago(one.at),
            ticked: one.id === board.id,
            onPick: () => host.boards.open(one.id),
          }),
        ),
    ),
    h(
      Rows,
      null,
      h(Row, { icon: Plus, label: said.create, onPick: () => create(host) }),
      h(Row, { icon: LayoutGrid, label: words.board.all, onPick: () => ui.dialog.set({ name: 'boards' }) }),
    ),
  )
}
