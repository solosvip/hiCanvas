import { createElement as h, useEffect, useRef, useState } from 'react'
import { useValue } from '@tldraw/state-react'
import { ImageUp, Images, MessageCircle } from 'lucide-react'
import { Compose } from './compose.js'
import { Spark } from './icons.js'
import { Button, glyph } from './parts.js'
import { words } from './words.js'

const useCamera = board => useValue('camera', () => board.interaction.state.get().camera, [board])
const lie = ({ x, y, w, h: tall }) => ({ transform: `translate(${x}px, ${y}px)`, width: w, height: tall })

// Pictures being made, each in the place it will lie in; done, it is uncovered from the top.
export function Making({ studio, board }) {
  const pending = useValue('being made', () => studio.agent.state.get().pending, [studio])
  useCamera(board)
  return pending.map(one => {
    const box = board.screenBox(one.box),
      small = box.w < 96
    return h(
      'div',
      { key: one.id, className: 'st-making', 'data-done': one.done ? '' : undefined, style: lie(box), 'aria-hidden': true },
      !small &&
        !one.done &&
        h(
          'div',
          { className: 'st-making-words' },
          glyph(Spark, 14),
          h('span', { className: 'st-cut' }, one.name),
          h('span', null, `${Math.round(one.progress * 100)}%`),
        ),
      !one.done && h('i', { className: 'st-making-bar', style: { transform: `scaleX(${one.progress})` } }),
    )
  })
}

// 调色 before it is used: a small copy of the picture, changed as the sliders move, laid over it.
export function Tuned({ studio, board }) {
  const tuning = useValue('tuning', () => studio.ui.tuning.get(), [studio]),
    canvas = useRef(null),
    run = useRef({ busy: false, next: null })
  useCamera(board)
  useEffect(() => {
    if (!tuning?.adjust) return
    const work = run.current
    work.next = tuning
    if (work.busy) return
    work.busy = true
    void (async () => {
      while (work.next) {
        const { src, adjust } = work.next
        work.next = null
        const drawn = await studio.host.pictures.draft(src, { adjust }, 420).catch(() => null)
        if (!drawn || !canvas.current) continue
        canvas.current.width = drawn.width
        canvas.current.height = drawn.height
        canvas.current.getContext('2d').drawImage(drawn, 0, 0)
        canvas.current.style.visibility = 'visible'
      }
      work.busy = false
    })()
  }, [tuning])
  if (!tuning?.adjust || !board.picture(tuning.id)) return null
  const [a, b, c, d, x, y] = board.matrix(tuning.id),
    clip = board.shownPart(tuning.id)
  return h('canvas', {
    ref: canvas,
    className: 'st-draft',
    style: {
      transform: `matrix(${a}, ${b}, ${c}, ${d}, ${x}, ${y})`,
      clipPath: `inset(${clip.top * 100}% ${clip.right * 100}% ${clip.bottom * 100}% ${clip.left * 100}%)`,
      visibility: 'hidden',
    },
    'aria-hidden': true,
  })
}

// The quick edit: one picture near, a line to write, and what might be done with it.
export function QuickEdit({ studio, board }) {
  const { ui, agent } = studio,
    quick = useValue('quick edit', () => ui.quick.get(), [ui]),
    [ideas, setIdeas] = useState(null)
  const picture = useValue('quick picture', () => quick && board.picture(quick.shapeId), [quick, board])
  useEffect(() => {
    setIdeas(null)
    if (!quick) return undefined
    if (!picture) {
      studio.closeQuick({ stay: true })
      return undefined
    }
    let live = true
    void agent.ideas(quick.shapeId, quick.markId && studio.marks.get(quick.markId)).then(found => {
      if (live) setIdeas(found)
    })
    return () => {
      live = false
    }
  }, [quick?.shapeId, quick?.markId, Boolean(picture)])
  // A press on the board beside the picture goes back.
  useEffect(() => {
    if (!quick) return undefined
    const press = event => {
      if (event.button || !event.target.closest?.('.st-canvas') || event.metaKey) return
      const box = board.canvas.getBoundingClientRect()
      if (board.pictureAt({ x: event.clientX - box.left, y: event.clientY - box.top })?.id !== quick.shapeId) studio.closeQuick()
    }
    const around = board.canvas.parentElement
    around.addEventListener('pointerdown', press, { capture: true })
    return () => around.removeEventListener('pointerdown', press, { capture: true })
  }, [quick, board])
  if (!quick || !picture) return null
  const said = words.quick,
    mark = quick.markId && studio.marks.get(quick.markId)
  const use = idea => {
    void studio.send([mark ? { mark } : { picture: { shapeId: picture.id, name: picture.name, src: picture.src } }, { text: ` ${idea}` }], {
      chosen: [picture.id],
    })
    studio.closeQuick()
  }
  return h(
    'div',
    { className: 'st-quick', role: 'dialog', 'aria-label': said.label },
    h(
      'div',
      { className: 'st-ideas' },
      ideas
        ? ideas.map((idea, i) =>
            h(
              'button',
              { key: idea, type: 'button', className: 'st-idea st-focus', style: { '--i': i }, onClick: () => use(idea) },
              glyph(Spark, 13),
              idea,
            ),
          )
        : [0, 1, 2].map(i => h('span', { key: i, className: 'st-idea', 'data-loading': '', style: { '--i': i } })),
    ),
    h(Compose, {
      key: `${quick.shapeId} ${quick.markId}`,
      studio,
      only: quick,
      hint: mark ? said.hintMark : said.hint,
      onSent: () => studio.closeQuick(),
      foot: h('span', { className: 'st-mute st-cut st-quick-about' }, picture.name),
    }),
  )
}

// The view shows nothing though there is something; or there is nothing yet.
export function Emptiness({ studio, board }) {
  const { ui } = studio,
    { interaction } = board
  const text = useValue(
    'emptiness',
    () => {
      const { hasContent, contentOffscreen, mode } = interaction.state.get()
      return !hasContent ? 'empty' : contentOffscreen && mode === 'idle' ? 'away' : ''
    },
    [interaction],
  )
  const quiet = useValue(
    'quiet',
    () => ui.marking.get() || Boolean(ui.quick.get()) || studio.agent.state.get().pending.length > 0 || interaction.state.get().toolId !== 'select',
    [studio, interaction],
  )
  if (quiet || !text) return null
  if (text === 'away')
    return h(
      'div',
      { className: 'st-away', role: 'status' },
      words.away.text,
      h(
        Button,
        {
          label: words.away.back,
          tip: false,
          onClick: () => {
            board.navigate('return-content')
            board.focus()
          },
        },
        words.away.back,
      ),
    )
  const said = words.empty,
    ways = [
      [ImageUp, said.upload, said.uploadNote, () => board.choosePictures()],
      [
        MessageCircle,
        said.say,
        said.sayNote,
        () => {
          ui.agent.set(true)
          setTimeout(() => studio.composer?.focus(true), 340)
        },
      ],
      [Images, said.library, said.libraryNote, () => ui.dialog.set({ name: 'library' })],
    ]
  return h(
    'div',
    { className: 'st-empty' },
    h('h2', null, said.title),
    h('p', null, said.text),
    h(
      'div',
      { className: 'st-empty-ways' },
      ways.map(([icon, name, note, run]) =>
        h('button', { key: name, type: 'button', className: 'st-way', onClick: run }, glyph(icon, 20), h('b', null, name), h('small', null, note)),
      ),
    ),
  )
}

// The name of a frame whose top has gone out of the view, kept at the edge while one is inside it.
export function FrameNames({ studio, board }) {
  const text = useValue(
    'frames above',
    () => {
      const { camera, viewport, focusMode } = board.interaction.state.get()
      if (focusMode || studio.ui.quick.get()) return '[]'
      return JSON.stringify(
        board.layers
          .get()
          .filter(one => one.type === 'frame' && !one.hidden)
          .map(one => ({ one, box: board.screenBox(board.box(one.id)), camera }))
          .filter(({ box }) => box.y < 34 && box.y + box.h > 130 && box.x < viewport.w - 60 && box.x + box.w > 60)
          .map(({ one, box }) => ({
            id: one.id,
            name: one.name,
            x: Math.round(Math.max(12, box.x + 4)),
            room: Math.round(Math.min(viewport.w, box.x + box.w) - Math.max(12, box.x + 4)),
          })),
      )
    },
    [studio, board],
  )
  return JSON.parse(text)
    .filter(one => one.room > 70)
    .slice(0, 4)
    .map(one =>
      h(
        'button',
        {
          key: one.id,
          type: 'button',
          className: 'st-frame-name st-cut st-focus',
          style: { transform: `translateX(${one.x}px)`, maxWidth: Math.min(240, one.room - 8) },
          tabIndex: -1,
          onClick: () => {
            board.choose(one.id)
            board.focus()
          },
        },
        one.name,
      ),
    )
}

// Files carried over the window: where they would go is said before they are let go, the board or the message.
export function DropHint({ place }) {
  const [over, setOver] = useState(false),
    at = useRef(null)
  useEffect(() => {
    const view = at.current.ownerDocument.defaultView,
      on = { capture: true },
      talk = place === 'talk'
    const has = event => [...(event.dataTransfer?.types ?? [])].includes('Files'),
      move = event => {
        if (has(event)) setOver(Boolean(event.target.closest?.('.st-agent')) === talk)
      }
    const end = () => setOver(false),
      leave = event => {
        if (!event.relatedTarget) end()
      }
    // Let go anywhere else, a file would open in place of the whole app.
    const stray = event => {
      if (has(event)) event.preventDefault()
    }
    view.addEventListener('dragover', move, on)
    view.addEventListener('dragleave', leave, on)
    view.addEventListener('drop', end, on)
    view.addEventListener('dragover', stray)
    view.addEventListener('drop', stray)
    return () => {
      view.removeEventListener('dragover', move, on)
      view.removeEventListener('dragleave', leave, on)
      view.removeEventListener('drop', end, on)
      view.removeEventListener('dragover', stray)
      view.removeEventListener('drop', stray)
    }
  }, [place])
  return h('div', { ref: at, className: 'st-drop', hidden: !over }, h('b', null, words.drop[place]))
}
