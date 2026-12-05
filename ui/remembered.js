import { useCallback, useState } from 'react'

// A choice the interface keeps from one visit to the next (#442), in the page's own storage on
// this machine, under the old interface's key and in its form, so that what was chosen there
// carries over. Where the page has no such storage (a test, storage refused) it holds for the
// visit only; a stored value of another kind than `initial` is not taken.
const storage = () => { try { return globalThis.localStorage ?? null } catch { return null } }

export function useRemembered(key, initial) {
  const [value, setValue] = useState(() => {
    try {
      const saved = storage()?.getItem(key), parsed = saved == null ? initial : JSON.parse(saved)
      return typeof parsed === typeof initial ? parsed : initial
    } catch { return initial }
  })
  const remember = useCallback(next => {
    setValue(next)
    try { storage()?.setItem(key, JSON.stringify(next)) } catch { /* 存不下时只在这次打开里记得。 */ }
  }, [key])
  return [value, remember]
}
