import { useEffect, useState } from 'react'
import { useAppWords } from '../app-language-react.js'
import { createBoards } from './boards.js'
import { currentConversationId } from './client.js'

// The open board's id and its name as the board list has it (the 界面语言's word for a board until
// it is read, or if it cannot be), for a button that opens the board menu; `rename` shows a new
// name at once (#446).
export function useBoardName() {
  const unnamed = useAppWords().boards.unnamed
  const [listed, setListed] = useState(null)
  const id = currentConversationId()
  useEffect(() => {
    createBoards().list().then(boards => setListed(boards.find(board => board.id === id)?.title || null)).catch(() => {})
  }, [id])
  return { id, name: listed || unnamed, rename: setListed }
}
