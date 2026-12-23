import { createElement as h, useState } from 'react'
import { useValue } from '@tldraw/state-react'
import { History, MessageCirclePlus, PanelRightClose, Trash2 } from 'lucide-react'
import { Popover } from '../kit/index.js'
import { Compose, put } from './compose.js'
import { Spark } from './icons.js'
import { DropHint } from './over-board.js'
import { Button } from './parts.js'
import { Talk } from './talk.js'
import { words } from './words.js'

const said = words.agent
// The conversation at the right of the board, and the button that brings it back.
export function AgentPanel({ studio, logo }) {
  const { ui, agent } = studio,
    open = useValue('conversation open', () => ui.agent.get(), [ui])
  const title = useValue(
    'chat title',
    () => {
      const now = agent.state.get()
      return now.chats.find(one => one.id === now.current).title
    },
    [agent],
  )
  const busy = useValue('agent busy', () => Boolean(agent.state.get().working), [agent])
  return h(
    'aside',
    {
      className: 'st-agent',
      'data-shut': open ? undefined : '',
      'aria-label': said.label,
      'aria-hidden': !open || undefined,
      inert: !open,
      onDrop: event => {
        const files = [...event.dataTransfer.files]
        if (files.length) {
          event.preventDefault()
          void put(studio, files, studio.composer)
        }
      },
    },
    h(
      'header',
      { className: 'st-agent-head' },
      h('h2', { className: 'st-cut' }, title),
      h(Button, {
        icon: MessageCirclePlus,
        label: said.new,
        side: 'bottom',
        quiet: true,
        onClick: () => {
          agent.newChat()
          studio.composer?.focus()
        },
      }),
      h(Chats, { studio }),
      h(Button, { icon: PanelRightClose, label: said.close, keys: '⌘J', side: 'bottom', quiet: true, onClick: () => ui.agent.set(false) }),
    ),
    h(Talk, { studio, logo }),
    h(Compose, { studio, busy }),
    h(DropHint, { place: 'talk' }),
  )
}
export function AgentButton({ studio }) {
  const { ui, agent } = studio,
    open = useValue('conversation open', () => ui.agent.get(), [ui]),
    busy = useValue('agent busy', () => Boolean(agent.state.get().working), [agent])
  if (open) return null
  return h(
    Button,
    {
      className: 'st-agent-open',
      icon: busy ? null : Spark,
      label: said.open,
      keys: '⌘J',
      side: 'bottom',
      onClick: () => {
        ui.agent.set(true)
        setTimeout(() => studio.composer?.focus(), 340)
      },
    },
    busy && h('i', { className: 'st-spin' }),
    said.open,
  )
}

function Chats({ studio }) {
  const { agent } = studio,
    [open, setOpen] = useState(false),
    { chats, current } = useValue('chats', () => agent.state.get(), [agent]),
    today = new Date().setHours(0, 0, 0, 0)
  const groups = [
    [said.today, chats.filter(one => one.at >= today)],
    [said.before, chats.filter(one => one.at < today)],
  ].filter(([, list]) => list.length)
  return h(
    Popover,
    {
      trigger: h(Button, { icon: History, label: said.history, side: 'bottom', quiet: true }),
      open,
      onOpenChange: setOpen,
      side: 'bottom',
      align: 'end',
      className: 'st-chats',
    },
    groups.map(([name, list]) =>
      h(
        'div',
        { key: name },
        h('div', { className: 'st-chat-group' }, name),
        list.map(chat =>
          h(
            'div',
            { key: chat.id, className: 'st-chat-row', 'data-on': chat.id === current || undefined },
            h(
              'button',
              {
                type: 'button',
                className: 'st-cut st-focus',
                onClick: () => {
                  agent.openChat(chat.id)
                  setOpen(false)
                },
              },
              chat.title,
            ),
            h(Button, {
              icon: Trash2,
              label: said.removeChat,
              tip: false,
              size: 'small',
              quiet: true,
              onClick: () => {
                const kept = agent.state.get()
                agent.removeChat(chat.id)
                studio.toast({ text: said.chatRemoved, label: words.undo, action: () => agent.set({ chats: kept.chats, current: kept.current }) })
              },
            }),
          ),
        ),
      ),
    ),
  )
}
