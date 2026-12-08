import { createElement as h } from 'react'
import { useRenderWords, useSay } from './language.js'

// What its generation is doing, in the 界面语言. Why it failed is the local service's words: kept
// with its sentence's name and values (`errorWording`, #547), said in the 界面语言 by the host; kept
// as a sentence alone (a frame failed before, an Agent's own words), shown as it is.
export function FrameState({ shape }) {
  const labels = useRenderWords().generation, say = useSay()
  const task = shape.meta?.hicanvasGeneration
  if (typeof task?.status !== 'string' || !Object.hasOwn(labels, task.status)) return null
  const title = labels[task.status]
  const reason = typeof task.error === 'string' && task.error
    ? task.errorWording ? say({ message: task.error, wording: task.errorWording }) : task.error : null
  return h('div', { 'data-generation-status': task.status, role: 'status', 'aria-live': 'polite', style: { position: 'absolute', inset: 0, pointerEvents: 'none', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 'var(--spacing-md)', padding: 'var(--spacing-xl)', overflow: 'hidden', overflowWrap: 'anywhere', textAlign: 'center', color: 'var(--color-canvas-ink)', fontFamily: 'var(--font-body-md)', fontSize: 'var(--text-body-md)' } },
    h('span', null, title), reason ? h('small', { style: { fontSize: 'var(--text-label-md)', color: 'var(--color-canvas-error)' } }, reason) : null)
}
