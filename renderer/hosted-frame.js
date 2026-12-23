import { useEffect, useRef, useState } from 'react'

// Keeps a page, film or Gist on the board showing what the content host has of it (#854). `load({ signal,
// onWaiting, onInvalidated })` gives its frame; `show` is told { frame } once it is there, or { error } with why it
// has to wait or cannot come. When the host no longer has it (the service was started again), it is loaded again by
// itself, but not while it is `busy` (being used, or its words edited); until the new one is there the old one stays.
export function createHostedFrame({ load, show }) {
  const controller = new AbortController(), { signal } = controller
  let frame = null, busy = false, lost = false
  async function start() {
    lost = false
    try {
      const next = await load({
        signal,
        onWaiting: error => { if (!signal.aborted && !frame) show({ error }) },
        onInvalidated: () => { lost = true; again() },
      })
      if (signal.aborted) { next.dispose(); return }
      const last = frame
      frame = next
      show({ frame })
      last?.dispose()
    } catch (error) { if (!signal.aborted && !frame) show({ error }) }
  }
  const again = () => { if (lost && !busy && !signal.aborted) void start() }
  void start()
  return {
    setBusy(value) { busy = value; again() },
    dispose() { controller.abort(); frame?.dispose() },
  }
}

// The same for an embed, loaded anew when `source` or `revision` changes: { frame }, { error } or, until either, null.
export function useHostedFrame({ source, revision, busy, load }) {
  const [shown, setShown] = useState(null), hosted = useRef(null)
  useEffect(() => {
    if (!source) return undefined
    const own = hosted.current = createHostedFrame({ load, show: state => setShown({ source, revision, ...state }) })
    return () => { hosted.current = null; own.dispose() }
  }, [source, revision])
  // After the one above, so a page loaded while it is in use knows that it is.
  useEffect(() => { hosted.current?.setBusy(busy) }, [source, revision, busy])
  return shown?.source === source && shown?.revision === revision ? shown : null
}
