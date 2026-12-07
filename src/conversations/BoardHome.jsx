import { useEffect, useState } from 'react'
import { LayoutDashboard, Plus } from 'lucide-react'
import { BoardPopover } from './BoardPopover.jsx'
import { conversationApi } from './client.js'
import { useAppWords } from '../app-language-react.js'

export function BoardHome({ message }) {
  const words = useAppWords().home
  const [form, setForm] = useState(null)
  const [hasBoards, setHasBoards] = useState(false)
  useEffect(() => { conversationApi('/api/conversations').then(data => setHasBoards(data.conversations.length > 0)).catch(() => {}) }, [form])
  const open = type => event => setForm({ type, anchor: event.currentTarget })
  return <main className="hc-board-home"><div className="hc-board-welcome hc-model-dialog">
    <LayoutDashboard className="hc-board-home-icon" aria-hidden="true" />
    <h1>{message || words.none}</h1><p>{hasBoards ? words.pick : words.welcome}</p>
    <div className="hc-model-actions">
      <button className="hc-primary hc-conversation-add" type="button" onClick={open('new')}>
        <Plus className="hc-settings-icon" aria-hidden="true" />{words.create}
      </button>
      {hasBoards && <button type="button" onClick={open('list')}>{words.choose}</button>}
    </div>
  </div>{form && <BoardPopover anchor={form.anchor} startCreating={form.type === 'new'} onClose={() => setForm(null)} />}</main>
}
