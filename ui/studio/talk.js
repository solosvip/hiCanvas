import { createElement as h, Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useValue } from '@tldraw/state-react'
import {
  ArrowDown,
  ArrowDownToLine,
  AtSign,
  Check,
  ChevronRight,
  CircleAlert,
  Clock3,
  Copy,
  LocateFixed,
  RotateCcw,
  ThumbsDown,
  ThumbsUp,
  WandSparkles,
} from 'lucide-react'
import { Chip, peekAt } from './chips.js'
import { peekOf } from './compose.js'
import { Seal } from './icons.js'
import { Button, Edges, glyph } from './parts.js'
import { words } from './words.js'

const said = words.agent
// What was said, and what the agent did with it. Kept at its end while one is there.
export function Talk({ studio, logo }) {
  const { agent } = studio,
    place = useRef(null),
    end = useRef(true),
    [away, setAway] = useState(false)
  const chat = useValue(
    'open chat',
    () => {
      const now = agent.state.get()
      return now.chats.find(one => one.id === now.current)
    },
    [agent],
  )
  const look = () => {
    const { scrollTop, scrollHeight, clientHeight } = place.current
    end.current = scrollHeight - scrollTop - clientHeight < 48
    setAway(!end.current)
  }
  const toEnd = smooth => place.current.scrollTo({ top: place.current.scrollHeight, behavior: smooth && !studio.calm() ? 'smooth' : 'auto' })
  useLayoutEffect(() => {
    end.current = true
    toEnd()
    look()
  }, [chat.id])
  useLayoutEffect(() => {
    if (chat.messages.at(-1)?.from === 'agent' && chat.messages.at(-1).state === 'working' && !chat.messages.at(-1).steps.length) end.current = true
    if (end.current) toEnd()
    look()
  }, [chat.messages])
  // The box below grows and shrinks: at its end the conversation stays there.
  useEffect(() => {
    const watch = new ResizeObserver(() => {
      if (end.current) toEnd()
      look()
    })
    watch.observe(place.current)
    return () => watch.disconnect()
  }, [])
  return h(
    Fragment,
    null,
    h(
      'div',
      { ref: place, className: 'st-talk st-scroll', onScroll: look, role: 'log', 'aria-label': said.label, tabIndex: -1 },
      chat.messages.length
        ? chat.messages.map(message =>
            h(message.from === 'user' ? Said : Reply, { key: message.id, message, studio, onSize: () => end.current && toEnd() }),
          )
        : h(Hello, { studio, logo }),
      h(Edges),
    ),
    h(
      'div',
      { className: 'st-to-end-place' },
      away && h(Button, { icon: ArrowDown, label: said.toEnd, className: 'st-to-end', onClick: () => toEnd(true) }),
    ),
  )
}

function Hello({ studio, logo }) {
  const { ui } = studio,
    rows = [
      [Seal, said.tryMark, said.tryMarkNote, 'C', () => studio.setMarking(true)],
      [
        AtSign,
        said.tryRef,
        said.tryRefNote,
        '@',
        () => {
          studio.composer.focus(true)
          studio.composer.write('@')
        },
      ],
      [
        WandSparkles,
        said.trySkill,
        said.trySkillNote,
        '/',
        () => {
          studio.composer.focus(true)
          studio.composer.write('/')
        },
      ],
    ]
  return h(
    'div',
    { className: 'st-hello' },
    h('img', { src: logo, alt: '' }),
    h('h3', null, said.hello),
    h('p', null, said.helloText),
    h(
      'div',
      { className: 'st-hello-rows' },
      rows.map(([icon, name, note, key, run]) =>
        h(
          'button',
          { key: name, type: 'button', className: 'st-hello-row', onClick: run, disabled: ui.marking.get() && key === 'C' },
          h('i', null, glyph(icon, 17)),
          h('span', null, h('b', null, name), h('small', null, note)),
          h('kbd', null, key),
        ),
      ),
    ),
  )
}

function Said({ message, studio }) {
  const peek = useMemo(() => peekAt(studio), [studio]),
    { ui } = studio
  return h(
    'div',
    { className: 'st-said' },
    h(
      'div',
      { className: 'st-said-words' },
      message.parts.map((part, i) => {
        if (part.text !== undefined) return h('span', { key: i }, part.text)
        const one = part.mark ?? part.picture,
          picture = studio.here()?.picture(one.shapeId),
          src = picture?.src ?? one.src
        const block = { ...one, kind: part.mark ? 'mark' : 'picture', src }
        const show = event => {
          peek.over(event.currentTarget, peekOf(studio, block))
          if (part.mark && picture) ui.past.set({ ...one })
        }
        return h(Chip, {
          key: i,
          block,
          onPointerEnter: show,
          onPointerLeave: () => {
            peek.out()
            ui.past.set(null)
          },
          onClick: () => {
            const board = studio.here()
            if (!board.picture(one.shapeId)) {
              studio.toast({ text: said.gone })
              return
            }
            void board.reveal([one.shapeId])
            if (part.mark) ui.past.set({ ...one })
            else board.choose(one.shapeId)
          },
        })
      }),
    ),
  )
}

function Reply({ message, studio, onSize }) {
  const { agent } = studio,
    { id, state, steps = [], text, results = [], next = [], kind, liked } = message,
    [open, setOpen] = useState(false),
    [copied, setCopied] = useState(false)
  const going = state === 'working',
    busy = useValue('agent busy', () => Boolean(agent.state.get().working), [agent])
  useEffect(() => {
    if (!copied) return undefined
    const timer = setTimeout(() => setCopied(false), 1600)
    return () => clearTimeout(timer)
  }, [copied])
  if (state === 'queued')
    return h(
      'div',
      { className: 'st-reply' },
      h(
        'div',
        { className: 'st-steps' },
        h(
          'div',
          null,
          h('span', null, glyph(Clock3, 14)),
          said.queued,
          h(Button, { size: 'small', quiet: true, tip: false, label: said.unqueue, onClick: () => agent.unqueue(id) }, said.unqueue),
        ),
      ),
    )
  const again = h(
    Button,
    { icon: RotateCcw, tone: 'line', size: 'small', disabled: busy, tip: false, label: said.retry, onClick: () => agent.retry(id) },
    said.retry,
  )
  return h(
    'div',
    { className: 'st-reply', 'aria-busy': going || undefined },
    going &&
      steps.length > 0 &&
      h(
        'div',
        { className: 'st-steps' },
        steps.map((one, i) =>
          h(
            'div',
            { key: i, 'data-state': one.state },
            h('span', null, one.state === 'working' ? h('i', { className: 'st-spin' }) : h(Check, { size: 14, strokeWidth: 2 })),
            one.state === 'working' ? (one.doing ?? one.label) : one.label,
          ),
        ),
      ),
    going &&
      !steps.length &&
      !text &&
      h(
        'div',
        { className: 'st-steps' },
        h('div', { 'data-state': 'working' }, h('span', null, h('i', { className: 'st-spin' })), said.stepsWorking),
      ),
    !going &&
      steps.length > 0 &&
      h(
        'button',
        { type: 'button', className: 'st-steps-fold st-focus', 'aria-expanded': open, onClick: () => setOpen(!open) },
        h(ChevronRight, { size: 14, strokeWidth: 2 }),
        said.steps(steps.length),
      ),
    !going &&
      open &&
      h(
        'div',
        { className: 'st-steps' },
        steps.map((one, i) => h('div', { key: i }, h('span', null, h(Check, { size: 14, strokeWidth: 2 })), one.label)),
      ),
    state === 'failed'
      ? h(
          'div',
          { className: 'st-fault' },
          h('div', null, h(CircleAlert, { size: 16, strokeWidth: 2 }), h('span', null, text)),
          h(
            'div',
            null,
            kind === 'key' &&
              h(
                Button,
                {
                  tone: 'brand',
                  size: 'small',
                  tip: false,
                  label: said.settings,
                  onClick: () => studio.ui.dialog.set({ name: 'settings', tab: 'models' }),
                },
                said.settings,
              ),
            again,
          ),
        )
      : text && h(Words, { text }),
    results.length > 0 &&
      h(
        'div',
        { className: 'st-results', 'data-many': results.length > 1 || undefined },
        results.map(one => h(Result, { key: one.shapeId, one, studio, small: results.length > 1, onSize })),
      ),
    state === 'done' &&
      h(
        'div',
        { className: 'st-reply-foot' },
        text &&
          h(Button, {
            icon: copied ? Check : Copy,
            label: copied ? said.copied : said.copy,
            size: 'small',
            quiet: true,
            onClick: () => {
              void navigator.clipboard?.writeText(text.replace(/^- /gm, '· ')).then(
                () => setCopied(true),
                () => {},
              )
            },
          }),
        h(Button, { icon: ThumbsUp, label: said.like, size: 'small', quiet: true, on: liked === true, onClick: () => agent.rate(id, true) }),
        h(Button, { icon: ThumbsDown, label: said.dislike, size: 'small', quiet: true, on: liked === false, onClick: () => agent.rate(id, false) }),
        message.request &&
          !message.request.fill &&
          h(Button, {
            icon: RotateCcw,
            label: said.again,
            size: 'small',
            quiet: true,
            disabled: busy,
            onClick: () => agent.send(message.request.parts, message.request),
          }),
      ),
    state === 'stopped' && message.request && h('div', { className: 'st-reply-next' }, again),
    state === 'done' &&
      next.length > 0 &&
      h(
        'div',
        { className: 'st-reply-next' },
        next.map((idea, i) =>
          h(
            'button',
            {
              key: idea,
              type: 'button',
              className: 'st-idea st-focus',
              style: { '--i': i },
              onClick: () => {
                const about = results[0] && studio.here().picture(results.at(-1).shapeId)
                void studio.send(
                  about ? [{ picture: { shapeId: about.id, name: about.name, src: about.src } }, { text: ` ${idea}` }] : [{ text: idea }],
                  { chosen: about ? [about.id] : [] },
                )
              },
            },
            idea,
          ),
        ),
      ),
  )
}
// Paragraphs, and lines that begin with a dash as a list.
function Words({ text }) {
  const out = []
  for (const line of text.split('\n')) {
    if (!line.trim()) continue
    if (line.startsWith('- ')) {
      if (out.at(-1)?.list) out.at(-1).list.push(line.slice(2))
      else out.push({ list: [line.slice(2)] })
    } else out.push({ line })
  }
  return h(
    'div',
    null,
    out.map((one, i) =>
      one.list
        ? h(
            'ul',
            { key: i },
            one.list.map((words, k) => h('li', { key: k }, words)),
          )
        : h('p', { key: i }, one.line),
    ),
  )
}

function Result({ one, studio, small, onSize }) {
  const [before, setBefore] = useState(false),
    here = useValue('result on the board', () => Boolean(studio.host.board.get()?.picture(one.shapeId)), [studio, one.shapeId])
  const find = () => {
    const board = studio.here()
    if (!here) {
      studio.toast({ text: said.gone })
      return
    }
    board.choose(one.shapeId)
    void board.reveal([one.shapeId], { always: true, max: 1.6 })
  }
  const hold = on => one.fromSrc && setBefore(on),
    stopHolding = () => hold(false)
  const compare = {
    onPointerDown: event => {
      event.currentTarget.setPointerCapture(event.pointerId)
      hold(true)
    },
    onPointerUp: stopHolding,
    onPointerCancel: stopHolding,
    onLostPointerCapture: stopHolding,
    onBlur: stopHolding,
    onKeyDown: event => {
      if ([' ', 'Enter'].includes(event.key)) {
        event.preventDefault()
        hold(true)
      }
    },
    onKeyUp: stopHolding,
  }
  return h(
    'div',
    { className: 'st-result', 'data-before': before || undefined },
    h(
      'button',
      { type: 'button', className: 'st-result-picture', onClick: find, 'aria-label': said.locateNamed(one.name) },
      h('img', { src: one.src, alt: one.name, draggable: false, onLoad: onSize }),
      one.fromSrc && h('img', { src: one.fromSrc, alt: '', draggable: false }),
      before && h('span', { className: 'st-result-tag' }, said.before),
    ),
    h(
      'div',
      { className: 'st-result-foot' },
      h('span', { className: 'st-cut', title: one.name }, one.name),
      one.fromSrc && h(Button, { icon: compareIcon, label: said.compare, size: 'small', quiet: true, on: before || undefined, ...compare }),
      !small && h(Button, { icon: LocateFixed, label: said.locate, size: 'small', quiet: true, onClick: find }),
      h(Button, {
        icon: ArrowDownToLine,
        label: said.download,
        size: 'small',
        quiet: true,
        onClick: () => studio.save(one.file ?? one.src, one.name),
      }),
    ),
  )
}
// Two halves of one picture, the before and the after.
const compareIcon = [
  ['rect', { x: 3, y: 4, width: 18, height: 16, rx: 2 }],
  ['path', { d: 'M12 2v20' }],
  ['path', { d: 'M15.5 9.5 18 12l-2.5 2.5M8.5 9.5 6 12l2.5 2.5' }],
]
