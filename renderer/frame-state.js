import { createElement as h } from 'react'
import { useRenderWords } from './language.js'

// What its generation is doing, in the 界面语言; why it failed is the service's own words, kept on the
// frame as they were said (#547 keeps a new one as its sentence's name and says it in the 界面语言).
export function FrameState({ shape }) {
  const labels = useRenderWords().generation
  const task = shape.meta?.hicanvasGeneration
  if (typeof task?.status !== 'string' || !Object.hasOwn(labels, task.status)) return null
  const title = labels[task.status]
  return h('div', { 'data-generation-status': task.status, role: 'status', 'aria-live': 'polite', style: { position: 'absolute', inset: 0, pointerEvents: 'none', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 'var(--spacing-md)', padding: 'var(--spacing-xl)', overflow: 'hidden', overflowWrap: 'anywhere', textAlign: 'center', color: 'var(--color-canvas-ink)', fontFamily: 'var(--font-body-md)', fontSize: 'var(--text-body-md)' } },
    h('span', null, title), typeof task.error === 'string' && task.error ? h('small', { style: { fontSize: 'var(--text-label-md)', color: 'var(--color-canvas-error)' } }, task.error) : null)
}
