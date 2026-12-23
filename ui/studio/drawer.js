import { createElement as h, useEffect, useMemo, useRef, useState } from 'react'
import { useValue } from '@tldraw/state-react'
import {
  ChevronRight,
  Eye,
  EyeOff,
  Frame,
  Group,
  Highlighter,
  History,
  Image,
  Layers,
  Lock,
  LockOpen,
  MoveUpRight,
  PanelLeftClose,
  Pencil,
  Search,
  Shapes,
  Slash,
  StickyNote,
  Type,
} from 'lucide-react'
import { Button, Edges, NameField, Segments, glyph } from './parts.js'
import { words } from './words.js'

const said = words.drawer,
  tall = 34
const icons = {
  frame: Frame,
  group: Group,
  image: Image,
  geo: Shapes,
  text: Type,
  note: StickyNote,
  arrow: MoveUpRight,
  line: Slash,
  draw: Pencil,
  highlight: Highlighter,
}

// What lies on the board, the topmost first, and what was done to it. Shut it keeps nothing going.
export function Drawer({ studio, board }) {
  const { ui } = studio,
    open = useValue('layers open', () => ui.layers.get(), [ui]),
    tab = useValue('drawer tab', () => ui.tab.get(), [ui])
  return h(
    'aside',
    { className: 'st-drawer', 'data-shut': open ? undefined : '', 'aria-label': said.layers, 'aria-hidden': !open || undefined, inert: !open },
    h(
      'div',
      { className: 'st-drawer-head' },
      h(Segments, {
        label: said.layers,
        role: 'tab',
        options: [
          ['layers', said.layers],
          ['history', said.history],
        ],
        value: tab,
        onPick: id => ui.tab.set(id),
      }),
      h(Button, { icon: PanelLeftClose, label: said.close, side: 'bottom', quiet: true, onClick: () => ui.layers.set(false) }),
    ),
    open && board && (tab === 'layers' ? h(LayerList, { studio, board }) : h(Steps, { board })),
  )
}

function LayerList({ studio, board }) {
  const { ui } = studio,
    { interaction } = board,
    place = useRef(null),
    field = useRef(null)
  const [asked, setAsked] = useState(''),
    [shut, setShut] = useState(() => new Set()),
    [drag, setDrag] = useState(null),
    [view, setView] = useState({ top: 0, tall: 800 })
  const all = useValue('layers', () => board.layers.get(), [board]),
    chosen = useValue('chosen', () => interaction.state.get().selectedIds, [interaction]),
    finding = useValue('finding', () => ui.finding.get(), [ui]),
    entering = useValue('entering', () => ui.entering.get(), [ui]),
    renaming = useValue('renaming', () => ui.renaming.get(), [ui])
  useEffect(() => {
    if (finding) {
      field.current.focus({ preventScroll: true })
      field.current.select()
    } else if (entering) place.current?.querySelector('[role="treeitem"][tabindex="0"]')?.focus({ preventScroll: true })
    // Asked for once: opened again another way, the keys stay where they are.
    ui.finding.set(0)
    ui.entering.set(0)
  }, [finding, entering])
  const rows = useMemo(() => {
    if (asked.trim())
      return all.filter(one => one.name.toLowerCase().includes(asked.trim().toLowerCase())).map(one => ({ ...one, depth: 0, kids: 0 }))
    const out = []
    let under = Infinity
    for (const one of all) {
      if (one.depth > under) continue
      under = Infinity
      out.push(one)
      if (shut.has(one.id)) under = one.depth
    }
    return out
  }, [all, asked, shut])
  // The row of what was just chosen on the board is brought into view.
  const first = chosen.length === 1 ? chosen[0] : null
  useEffect(() => {
    const at = rows.findIndex(one => one.id === first),
      box = place.current
    if (at >= 0 && box && (at * tall < box.scrollTop || (at + 1) * tall > box.scrollTop + box.clientHeight - 16))
      box.scrollTo({ top: at * tall - box.clientHeight / 2, behavior: studio.calm() ? 'auto' : 'smooth' })
  }, [first])
  const from = Math.max(0, Math.floor(view.top / tall) - 12),
    to = Math.min(rows.length, Math.ceil((view.top + view.tall) / tall) + 12)
  const fold = id =>
    setShut(now => {
      const next = new Set(now)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  const take = (one, event) => {
    if (one.locked) {
      interaction.select({ ids: [one.id] })
      void board.reveal([one.id])
      return
    }
    if ((event.shiftKey || event.metaKey) && chosen.length)
      board.chooseMany(chosen.includes(one.id) ? chosen.filter(id => id !== one.id) : [...chosen, one.id])
    else board.choose(one.id)
    void board.reveal([one.id])
  }
  // Dragged by its row: above or below another, or into a frame.
  const press = (event, one) => {
    if (event.button || asked || event.target.closest('button, input')) return
    const began = event.clientY,
      list = place.current,
      node = event.currentTarget
    let to = null
    const move = now => {
      if (!to && Math.abs(now.clientY - began) < 5) return
      const box = list.getBoundingClientRect(),
        y = now.clientY - box.top + list.scrollTop,
        at = Math.max(0, Math.min(rows.length - 1, Math.floor(y / tall))),
        part = y / tall - at,
        over = rows[at]
      if (now.clientY < box.top + 24) list.scrollTop -= 8
      else if (now.clientY > box.bottom - 24) list.scrollTop += 8
      to = {
        id: one.id,
        at,
        target: over.id,
        where: ['frame', 'group'].includes(over.type) && over.id !== one.id && part > 0.28 && part < 0.72 ? 'into' : part < 0.5 ? 'above' : 'below',
        depth: over.depth,
      }
      setDrag(to)
    }
    const end = () => {
      node.removeEventListener('pointermove', move)
      node.removeEventListener('pointerup', end)
      node.removeEventListener('pointercancel', end)
      setDrag(null)
      if (to && to.target !== one.id) board.move(one.id, to.target, to.where)
      if (to) list.dataset.dragged = '1'
      setTimeout(() => delete list.dataset.dragged)
    }
    node.setPointerCapture(event.pointerId)
    node.addEventListener('pointermove', move)
    node.addEventListener('pointerup', end)
    node.addEventListener('pointercancel', end)
  }
  const keys = (event, one, at) => {
    if (event.target !== event.currentTarget) return
    const go = next => {
      event.preventDefault()
      const row = rows[next]
      if (!row) return
      place.current.querySelector(`[data-row="${CSS.escape(row.id)}"]`)?.focus()
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      board.focus()
    }
    if (event.key === 'ArrowDown') go(at + 1)
    if (event.key === 'ArrowUp') go(at - 1)
    if ((event.key === 'ArrowRight' && one.kids && shut.has(one.id)) || (event.key === 'ArrowLeft' && one.kids && !shut.has(one.id))) {
      event.preventDefault()
      fold(one.id)
    }
    if (event.key === ' ') {
      event.preventDefault()
      take(one, event)
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      ui.renaming.set(one.id)
    }
    if (['Backspace', 'Delete'].includes(event.key) && !one.locked) {
      event.preventDefault()
      void board.remove(one.id)
      go(at + 1)
    }
  }
  const row = (one, at) =>
    h(
      'div',
      {
        key: one.id,
        'data-row': one.id,
        className: 'st-row',
        role: 'treeitem',
        tabIndex:
          at ===
          Math.max(
            0,
            rows.findIndex(row => chosen.includes(row.id)),
          )
            ? 0
            : -1,
        'aria-level': one.depth + 1,
        'aria-selected': chosen.includes(one.id),
        'aria-expanded': one.kids ? !shut.has(one.id) : undefined,
        'data-faint': one.hidden || undefined,
        'data-drop': drag?.where === 'into' && drag.target === one.id ? 'into' : undefined,
        style: { '--depth': one.depth },
        title: said.rename,
        onPointerDown: event => press(event, one),
        onClick: event => {
          if (!place.current.dataset.dragged && !event.target.closest('button, input')) take(one, event)
        },
        onDoubleClick: event => {
          if (!event.target.closest('button')) ui.renaming.set(one.id)
        },
        onKeyDown: event => keys(event, one, at),
      },
      one.kids > 0 &&
        h(
          'button',
          {
            type: 'button',
            className: 'st-row-fold',
            tabIndex: -1,
            'aria-label': said.fold,
            'aria-expanded': !shut.has(one.id),
            onClick: () => fold(one.id),
          },
          h(ChevronRight, { size: 14, strokeWidth: 2.2 }),
        ),
      h(
        'span',
        { className: 'st-thumb', 'data-picture': one.src ? '' : undefined, style: one.src ? { backgroundImage: `url("${one.src}")` } : undefined },
        !one.src && glyph(icons[one.type] ?? Shapes, 15),
      ),
      renaming === one.id
        ? h(NameField, {
            className: 'st-row-input',
            label: words.menuBoard.rename,
            value: one.name,
            onDone: name => {
              if (name) void board.rename(one.id, name)
              ui.renaming.set(null)
            },
          })
        : h('span', { className: 'st-row-name st-cut' }, one.name),
      renaming !== one.id &&
        h(
          'span',
          { className: 'st-row-tools' },
          h(Button, {
            icon: one.locked ? Lock : LockOpen,
            iconSize: 14,
            label: one.locked ? said.unlock : said.lock,
            size: 'small',
            quiet: true,
            'data-stays': one.locked ? '' : undefined,
            onClick: () => board.toggleLock(one.id),
          }),
          h(Button, {
            icon: one.hidden ? EyeOff : Eye,
            iconSize: 14,
            label: one.hidden ? said.show : said.hide,
            size: 'small',
            quiet: true,
            'data-stays': one.hidden ? '' : undefined,
            onClick: () => board.toggleHidden(one.id),
          }),
        ),
    )
  return [
    h(
      'div',
      { key: 'find', className: 'st-drawer-find' },
      h(Search, { size: 14, strokeWidth: 2 }),
      h('input', {
        ref: field,
        className: 'st-field',
        type: 'text',
        role: 'searchbox',
        placeholder: said.find,
        'aria-label': said.find,
        value: asked,
        onChange: event => setAsked(event.target.value),
        onKeyDown: event => {
          if (event.key === 'Escape') {
            event.stopPropagation()
            asked ? setAsked('') : board.focus()
          }
          if (event.key === 'Enter' && rows[0]) take(rows[0], event)
        },
      }),
    ),
    rows.length
      ? h(
          'div',
          {
            key: 'rows',
            ref: place,
            className: 'st-rows st-scroll',
            role: 'tree',
            'aria-label': said.layers,
            'data-folds': rows.some(one => one.kids) ? '' : undefined,
            onScroll: event => setView({ top: event.currentTarget.scrollTop, tall: event.currentTarget.clientHeight }),
          },
          h(
            'div',
            { style: { position: 'relative', paddingTop: from * tall, height: rows.length * tall } },
            rows.slice(from, to).map((one, i) => row(one, from + i)),
            drag &&
              drag.where !== 'into' &&
              h('i', { className: 'st-drop-line', style: { '--depth': drag.depth, top: (drag.at + (drag.where === 'below' ? 1 : 0)) * tall - 1 } }),
          ),
          h(Edges),
        )
      : h(
          'div',
          { key: 'none', className: 'st-none' },
          h(Layers, { size: 22, strokeWidth: 1.6 }),
          h('b', null, asked ? said.missing : said.none),
          !asked && h('span', null, said.noneHint),
        ),
  ]
}

// Each step told in words, the last on top; a press goes back to it, or on again.
function Steps({ board }) {
  const { list, at } = useValue('steps', () => board.steps.get(), [board]),
    clock = time => new Date(time).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
  const [going, setGoing] = useState(false),
    jump = async to => {
      if (going || to === at) return
      setGoing(true)
      try {
        await board.jump(to)
      } finally {
        setGoing(false)
      }
    }
  if (!list.length)
    return h('div', { className: 'st-none' }, h(History, { size: 22, strokeWidth: 1.6 }), h('b', null, said.steps), h('span', null, said.stepsHint))
  const row = (key, label, time, index) =>
    h(
      'div',
      {
        key,
        className: 'st-row st-step st-focus',
        role: 'option',
        tabIndex: 0,
        'aria-selected': false,
        'aria-current': index === at ? 'step' : undefined,
        'data-undone': index > at || undefined,
        onClick: () => jump(index),
        onKeyDown: event => {
          if (['Enter', ' '].includes(event.key)) {
            event.preventDefault()
            void jump(index)
          }
        },
      },
      h('span', { className: 'st-cut' }, label),
      time && h('time', null, clock(time)),
    )
  return h(
    'div',
    { className: 'st-rows st-scroll', role: 'listbox', 'aria-label': said.history },
    list.map((step, i) => row(step.id, step.label, step.at, i + 1)).reverse(),
    row('start', said.start, null, 0),
    h(Edges),
  )
}
