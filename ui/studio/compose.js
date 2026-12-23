import { createElement as h, Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { react } from '@tldraw/state'
import { useValue } from '@tldraw/state-react'
import { ArrowUp, Bot, GalleryVertical, Lightbulb, MessageCircle, Plus, Square, SunMoon, WandSparkles } from 'lucide-react'
import { Menu } from '../kit/index.js'
import { Chip, drawChip, peekAt } from './chips.js'
import { createComposer } from './composer.js'
import { AiImage, Cutout, Spark } from './icons.js'
import { Button, Row, glyph } from './parts.js'
import { newId, plainMark } from './state.js'
import { words } from './words.js'

const said = words.agent
const modeIcons = { agent: Bot, ask: MessageCircle, image: Spark },
  skillIcons = { poster: AiImage, cover: GalleryVertical, night: SunMoon, clean: Cutout }
const blockOfMark = ({ id, n, name, src, x, y, shapeId, picture }) => ({ kind: 'mark', id, n, name, src, x, y, shapeId, picture })
const blockOfPicture = ({ id, name, src }) => ({ kind: 'picture', shapeId: id, name, src })
const same = (a, b) => a && a.n === b.n && a.name === b.name && a.x === b.x && a.y === b.y && a.src === b.src

// The box one writes to the agent in. At the right it follows the board: a mark put on a picture is in the
// words at once and goes from them with it, and what is chosen waits above, taken along as one writes. In
// the quick edit (`only`: its picture and mark) it is about that one picture.
export function Compose({ studio, only, hint = said.hint, foot, onSent }) {
  const { host, ui, marks, agent } = studio,
    write = useRef(null),
    box = useRef(null),
    ghosts = useRef([])
  const [full, setFull] = useState(false),
    [asking, setAsking] = useState(null),
    [at, setAt] = useState(0),
    [sending, setSending] = useState(false)
  const now = useRef({}),
    peek = useMemo(() => peekAt(studio), [studio])
  const working = useValue('agent at work', () => Boolean(agent.state.get().working), [agent])

  const rows = asking ? found(studio, asking) : []
  now.current = { rows, at: Math.min(at, Math.max(0, rows.length - 1)), asking }
  const submit = async () => {
    const composer = box.current
    if (composer.empty() || sending) return
    const parts = composer
      .items()
      .map(({ text, block }) =>
        text !== undefined
          ? { text }
          : block.kind === 'mark'
            ? { mark: plainMark({ ...block, part: marks.get(block.id)?.part }) }
            : { picture: { shapeId: block.shapeId, name: block.name, src: block.src } },
      )
    const chosen = only ? [only.shapeId] : chosenPictures(host.board.get()).map(one => one.id)
    setSending(true)
    try {
      composer.clear()
      await studio.send(trimmed(parts), { chosen })
      onSent?.()
    } finally {
      setSending(false)
    }
  }
  const choose = row => {
    const composer = box.current,
      { asking } = now.current
    if (!row || !asking) return
    setAsking(null)
    if (row.kind === 'skill') composer.swap(asking, () => composer.write(row.words))
    else
      composer.swap(asking, from => {
        composer.insert(newId('ref'), blockOfPicture(row), { at: from, quiet: true })
        composer.write(' ')
      })
  }

  useEffect(() => {
    const composer = createComposer(write.current, {
      draw: drawChip,
      alive: (key, block) => block.kind !== 'mark' || Boolean(marks.get(key)),
      onChange: () => setFull(!composer.empty()),
      onGone: keys => {
        const gone = keys.filter(key => marks.get(key))
        if (gone.length && !only) void marks.remove(gone)
      },
      onQuery: query => {
        setAsking(old => (JSON.stringify(old) === JSON.stringify(query) ? old : query))
        if (!query) setAt(0)
      },
      onTyping() {
        const waiting = ghosts.current.splice(0)
        for (const one of waiting) composer.insert(newId('ref'), blockOfPicture(one), { quiet: true })
        return waiting.length > 0
      },
      onFiles: files => void put(studio, files, composer),
      onKey(event) {
        const { rows, at, asking } = now.current
        if (asking && rows.length) {
          const by = { ArrowDown: 1, ArrowUp: -1 }[event.key]
          if (by) {
            setAt((at + by + rows.length) % rows.length)
            return true
          }
          if ((event.key === 'Enter' && !event.shiftKey) || event.key === 'Tab') {
            choose(rows[at])
            return true
          }
        }
        if (event.key === 'Escape') {
          if (asking) {
            setAsking(null)
            return true
          }
          if (only) {
            studio.closeQuick()
            return true
          }
          studio.here()?.focus()
          return true
        }
        if (event.key === 'Enter' && !event.shiftKey) {
          void now.current.submit()
          return true
        }
        // ⌘Z takes back what was done last: words written here, or a mark put on the board since.
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z' && !only) {
          const { list, at: done } = host.board.get().steps.get(),
            step = event.shiftKey ? list[done] : list[done - 1]
          if (step?.kind === 'mark' && (event.shiftKey ? !composer.canRedo?.() : step.at >= composer.lastAt())) {
            void host.board.get().interaction[event.shiftKey ? 'redo' : 'undo']()
            return true
          }
        }
        return false
      },
    })
    box.current = composer
    if (!only) studio.composer = composer
    if (only) {
      const mark = only.markId && marks.get(only.markId)
      if (mark) composer.insert(mark.id, blockOfMark(mark), { quiet: true, fresh: false })
      composer.focus(true)
    }
    // The marks on the board and the ones in the words are the same ones.
    const stop = only
      ? null
      : react('studio marks in the message', () => {
          const list = marks.list.get(),
            ids = new Set(list.map(one => one.id))
          queueMicrotask(() => {
            for (const [key, block] of [...composer.blocks]) if (block.kind === 'mark' && !ids.has(key)) composer.remove(key, { quiet: true })
            for (const mark of list) {
              const block = blockOfMark(mark)
              if (!composer.has(mark.id)) composer.insert(mark.id, block, { quiet: true, at: composer.at(mark.id) ?? undefined })
              else if (!same(composer.blocks.get(mark.id), block)) composer.update(mark.id, block)
            }
          })
        })
    return () => {
      stop?.()
      composer.dispose()
      peek.out()
    }
  }, [studio])
  now.current.submit = submit
  // Words put here from elsewhere (an idea pressed, 接着改).
  const given = useValue('words to write', () => (only ? null : ui.draftText.get()), [ui, only])
  useEffect(() => {
    if (given) {
      box.current.set(given.text)
      ui.draftText.set(null)
    }
  }, [given])

  // The blocks are the browser's; what is done with them is heard here.
  const blockOf = event => {
    const node = event.target.closest?.('[data-key]')
    return node && write.current.contains(node) ? node : null
  }
  const on = {
    onPointerOver(event) {
      const node = blockOf(event),
        block = node && box.current.blocks.get(node.dataset.key)
      if (!block || node.contains(event.relatedTarget)) return
      if (block.kind === 'mark') ui.lit.set(block.id)
      peek.over(node, peekOf(studio, block))
    },
    onPointerOut(event) {
      const node = blockOf(event)
      if (node && !node.contains(event.relatedTarget)) {
        ui.lit.set(null)
        peek.out()
      }
    },
    onClick(event) {
      const node = blockOf(event),
        block = node && box.current.blocks.get(node.dataset.key)
      if (!block) return
      peek.out()
      // What is written next goes on behind it, not where the browser puts the caret.
      box.current.behind(node.dataset.key)
      const root = node.closest('.st-root').getBoundingClientRect(),
        { left, top, width, height } = node.getBoundingClientRect()
      if (block.kind === 'mark') studio.openMarkMenu(block.id, { left: left - root.left, top: top - root.top, width, height })
      else {
        const board = studio.here()
        if (board.picture(block.shapeId)) {
          board.choose(block.shapeId)
          void board.reveal([block.shapeId])
        }
      }
    },
  }
  return h(
    'div',
    { className: only ? 'st-compose-in' : 'st-compose' },
    asking && rows.length > 0 && h(Pick, { rows, at: now.current.at, onAt: setAt, onPick: choose, kind: asking.kind }),
    asking &&
      !rows.length &&
      asking.kind === '@' &&
      asking.words &&
      h('div', { className: 'st-pick' }, h('div', { className: 'st-menu-title' }, said.refNone)),
    h(
      'div',
      { className: only ? undefined : 'st-box' },
      !only && h(Ghosts, { studio, ghosts, write: box, peek }),
      h('div', {
        ref: write,
        className: 'st-write',
        contentEditable: true,
        suppressContentEditableWarning: true,
        role: 'textbox',
        'aria-multiline': true,
        'aria-label': hint,
        'data-hint': hint,
        'data-small': only ? '' : undefined,
        spellCheck: false,
        // Written on with a mark's menu still open: the menu is out of the way.
        onInput: () => studio.shutMarkMenu?.(),
        ...on,
      }),
      h(
        'div',
        { className: only ? 'st-quick-foot' : 'st-compose-foot' },
        foot ?? h(Foot, { studio, write: box }),
        working && !full && !only
          ? h(Button, { icon: Square, iconSize: 14, label: said.stop, tone: 'brand', className: 'st-send', onClick: () => agent.stop() })
          : h(Button, {
              icon: ArrowUp,
              label: full ? said.send : said.nothing,
              keys: full ? '↩' : undefined,
              tone: 'brand',
              className: 'st-send',
              disabled: !full,
              busy: sending,
              onClick: submit,
            }),
      ),
    ),
  )
}
const trimmed = parts =>
  parts
    .map((part, i) => (part.text === undefined ? part : { text: i === parts.length - 1 ? part.text.replace(/\s+$/, '') : part.text }))
    .filter(part => part.text !== '')
const chosenPictures = board =>
  board
    ? board.interaction.state
        .get()
        .selectedIds.map(id => board.picture(id))
        .filter(Boolean)
    : []
export function peekOf(studio, { kind, id, n, shapeId, name, src, x, y, picture }) {
  const real = studio.here()?.picture(shapeId)
  return kind === 'mark'
    ? { src: real?.src ?? src, n, x, y, name: studio.marks.get(id)?.name ?? name, picture: real?.name ?? picture, gone: !real }
    : { src: real?.src ?? src, name: real?.name ?? name, gone: !real }
}

// What is chosen on the board: taken into the words as soon as one writes, or by a press.
function Ghosts({ studio, ghosts, write, peek }) {
  const { host, marks } = studio
  const chosen = JSON.parse(
    useValue(
      'chosen pictures',
      () => JSON.stringify(studio.ui.marking.get() ? [] : chosenPictures(host.board.get()).map(({ id, name, src }) => ({ id, name, src }))),
      [host],
    ),
  )
  const inWords = JSON.parse(useValue('pictures marked', () => JSON.stringify(marks.list.get().map(one => one.shapeId)), [marks]))
  const [, look] = useState(0),
    used = new Set([...(write.current?.blocks.values() ?? [])].map(block => block.shapeId))
  ghosts.current = chosen.filter(one => !inWords.includes(one.id) && !used.has(one.id)).slice(0, 6)
  useEffect(() => {
    const turn = () => look(n => n + 1),
      node = write.current && document.querySelector('.st-compose .st-write')
    node?.addEventListener('input', turn)
    return () => node?.removeEventListener('input', turn)
  }, [])
  if (!ghosts.current.length) return null
  return h(
    'div',
    { className: 'st-ghosts' },
    ghosts.current.map(one =>
      h(Chip, {
        key: one.id,
        block: blockOfPicture(one),
        ghost: true,
        onPointerEnter: event => peek.over(event.currentTarget, { src: one.src, name: one.name }),
        onPointerLeave: peek.out,
        onClick: () => {
          peek.out()
          write.current.focus()
          write.current.insert(newId('ref'), blockOfPicture(one))
          look(n => n + 1)
        },
      }),
    ),
  )
}

// Pictures by @, skills by /.
function found({ host, agent }, { kind, words: asked }) {
  if (kind === '/') return agent.skills.filter(one => one.name.includes(asked)).map(one => ({ ...one, kind: 'skill' }))
  return (host.board.get()?.images.get() ?? [])
    .filter(one => one.name.toLowerCase().includes(asked.toLowerCase()))
    .slice(0, 12)
    .map(one => ({ ...one, kind: 'picture' }))
}
function Pick({ rows, at, kind, onAt, onPick }) {
  const list = useRef(null)
  useEffect(() => {
    list.current.querySelector('[data-at]')?.scrollIntoView({ block: 'nearest' })
  }, [at])
  return h(
    'div',
    { ref: list, className: 'st-pick st-scroll', role: 'listbox', 'aria-label': kind === '@' ? said.tryRef : said.skill },
    rows.map((row, i) =>
      h(
        'button',
        {
          key: row.id,
          type: 'button',
          role: 'option',
          'aria-selected': i === at,
          tabIndex: -1,
          className: 'st-pick-row',
          'data-at': i === at ? '' : undefined,
          onPointerMove: () => onAt(i),
          onPointerDown: event => {
            event.preventDefault()
            onPick(row)
          },
        },
        h('i', row.src ? { style: { backgroundImage: `url("${row.src}")` } } : null, !row.src && glyph(skillIcons[row.id] ?? Spark, 16)),
        h('span', { className: 'st-cut' }, row.name, row.note && h('small', { className: 'st-cut' }, row.note)),
      ),
    ),
  )
}
// Pictures from the computer: put on the board, and into the words.
export async function put(studio, files, composer) {
  const board = studio.here(),
    before = new Set(board.pictures().map(one => one.id))
  await board.addFiles(files)
  const came = board.pictures().filter(one => !before.has(one.id))
  if (!came.length) return
  composer.focus()
  for (const one of came) composer.insert(newId('ref'), blockOfPicture(one))
  studio.toast({ tone: 'good', text: said.attached })
}

function Foot({ studio, write }) {
  const { agent } = studio,
    { mode, deep, models, model, keys } = useValue('agent settings', () => agent.state.get(), [agent])
  const files = useRef(null),
    using = models.find(one => one.id === model),
    low = { side: 'top', align: 'start' }
  return h(
    Fragment,
    null,
    h('input', {
      ref: files,
      type: 'file',
      accept: 'image/png,image/jpeg,image/webp,image/gif',
      multiple: true,
      hidden: true,
      onChange: event => {
        const list = [...event.target.files]
        event.target.value = ''
        if (list.length) void put(studio, list, write.current)
      },
    }),
    h(Button, { icon: Plus, label: said.add, size: 'small', quiet: true, onClick: () => files.current.click() }),
    h(
      Menu,
      { ...low, className: 'st-rich', trigger: h(Button, { icon: WandSparkles, label: said.skill, keys: '/', size: 'small', quiet: true }) },
      agent.skills.map(one =>
        h(Row, {
          key: one.id,
          icon: skillIcons[one.id] ?? Spark,
          label: one.name,
          note: one.note,
          onPick: () => setTimeout(() => write.current.set(one.words)),
        }),
      ),
    ),
    h(
      Menu,
      {
        ...low,
        className: 'st-rich',
        trigger: h(Button, { icon: modeIcons[mode], label: said.mode, size: 'small', quiet: true, caret: true }, said.modes[mode][0]),
      },
      Object.entries(said.modes).map(([id, [name, note]]) =>
        h(Row, { key: id, icon: modeIcons[id], label: name, note, ticked: id === mode, onPick: () => agent.set({ mode: id }) }),
      ),
    ),
    h(Button, { icon: Lightbulb, label: said.deep, size: 'small', quiet: true, on: deep, onClick: () => agent.set({ deep: !deep }) }),
    h(
      Menu,
      { ...low, align: 'end', className: 'st-rich', trigger: h(Button, { label: said.model, size: 'small', quiet: true, caret: true }, using.name) },
      models.map(one =>
        h(Row, {
          key: one.id,
          label: one.name,
          note: keys[one.id] ? said.keyed : one.note,
          ticked: one.id === model,
          onPick: () => agent.set({ model: one.id }),
        }),
      ),
    ),
  )
}
