import { useEffect } from 'react'
import { useValue } from '@tldraw/state-react'
import { ANNOTATION_STATUS_TIME } from './annotation-send.js'

// The export of a web page, film or slide set as its button says it (#443). It draws nothing. The export
// is not the button's (#907): `exports` is the host's, which carries it on whether or not one shows;
// `start(id, format)` begins it, `of(id)` says how it goes, `watch(id)` that this button shows it and
// `clear(id)` that what it says at the end has been seen. `words` is the table's exportMenu and
// `describe` says a failure in the 界面语言. `disabled` greys it while there is nothing to export.
export function useExportJob(id, exports, { words, describe, disabled = false }) {
  const job = useValue('export', () => exports.of(id), [exports, id])
  useEffect(() => exports.watch(id), [exports, id])
  const status = job?.status ?? 'idle'
  useEffect(() => {
    if (status !== 'sent') return undefined
    const timer = setTimeout(() => exports.clear(id), ANNOTATION_STATUS_TIME)
    return () => clearTimeout(timer)
  }, [status, exports, id])
  const off = disabled || status === 'sending'
  const sending = job?.progress == null ? words.sending : words.rendering(Math.round(job.progress * 100))
  // Said when shown: the host's failure in the 界面语言 then.
  const failed = describe(job?.failure) || words.failed
  const done = job?.online?.length ? words.online(job.online) : words.sent
  return {
    status, off, sending, failed,
    label: ({ sending, sent: done, error: failed })[status] ?? words.name,
    start: format => { if (!off) exports.start(id, format) },
  }
}
