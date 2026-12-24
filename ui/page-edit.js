import { useEffect, useState } from 'react'

// 编辑文本 on a chosen web page or film, and 完成编辑 while its words are edited (#443), as the old one's
// on 2026-12-05. It draws nothing. 编辑文本 has the host's `editPage(id)` hand the page the pointer, as a
// double press does, and the keys; 完成编辑 has its `finishPageEdit(id)` save what was written and end the
// editing. While it saves it is 'saving'; when it could not, 'error' until it is pressed again. `words`
// is the table's pageEdit, and `label` is what the button says now.
export function usePageEdit(chosen, media, words) {
  const [status, setStatus] = useState('idle')
  useEffect(() => { setStatus('idle') }, [chosen.id, chosen.editing])
  const press = async () => {
    if (!chosen.editing) { media.editPage(chosen.id); return }
    if (status === 'saving') return
    setStatus('saving')
    try {
      await media.finishPageEdit(chosen.id)
      setStatus('idle')
    } catch { setStatus('error') }
  }
  const name = chosen.editing ? words.done : words.start
  return { status, press, name, label: status === 'saving' ? words.saving : status === 'error' ? words.failed : name }
}
