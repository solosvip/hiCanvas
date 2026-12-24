import { useState, useSyncExternalStore } from 'react'
import { useDescribe } from './language.js'

// The image model a generation panel sends with (#447), apart from the list it is chosen from: what the
// host knows of them (`models`, as model-select.js has it), `choose(id)`, whether one is being chosen, and
// what is said when that failed or they could not be read, in the 界面语言 then (useDescribe).
export function useModelChoice(models) {
  const describe = useDescribe()
  const known = useSyncExternalStore(models.subscribe, models.get, models.get)
  const [failure, setFailure] = useState(null)
  const [busy, setBusy] = useState(false)
  const choose = async id => {
    setBusy(true)
    try { await models.select(id); setFailure(null) } catch (error) { setFailure(error ?? null) } finally { setBusy(false) }
  }
  return { known, busy, choose, message: describe(failure) || describe(known.error) }
}
