import { useEffect, useState } from 'react'
import { conversationApi, currentConversationId } from './client.js'

// The open board's id and its name as the board list has it ('画板' until it is read, or if it cannot
// be), for a button that opens the board menu; `rename` shows a new name at once (#446).
export function useBoardName() {
  const [name, rename] = useState('画板')
  const id = currentConversationId()
  useEffect(() => {
    conversationApi('/api/conversations').then(data => rename(data.conversations.find(c => c.id === id)?.title || '画板')).catch(() => {})
  }, [id])
  return { id, name, rename }
}
