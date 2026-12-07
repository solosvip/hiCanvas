import { useEffect, useState } from 'react'
import { appWords } from '../app-language.js'
import { conversationApi, currentConversationId } from './client.js'

// The open board's id and its name as the board list has it (`unnamed` until it is read, or if it
// cannot be), for a button that opens the board menu; `rename` shows a new name at once (#446).
export function useBoardName(unnamed) {
  const [known, rename] = useState(null)
  const id = currentConversationId()
  useEffect(() => {
    conversationApi('/api/conversations').then(data => rename(data.conversations.find(c => c.id === id)?.title || null)).catch(() => {})
  }, [id])
  return { id, name: known || unnamed, rename }
}

// The name a new board is made with: what was typed, or, typed nothing, the 界面语言 `language`'s
// name for a new board (spec #536); a board keeps the name it was made with.
export const newBoardTitle = (typed, language) => typed.trim() || appWords(language).boards.untitled
