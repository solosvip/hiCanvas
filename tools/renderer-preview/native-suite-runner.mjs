import { writeFile } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { nativePart, stages } from './native-part.mjs'

async function waitUntilReady(contents) {
  const end = Date.now() + 30000
  while (Date.now() < end) {
    const state = await contents.executeJavaScript('window.__HICANVAS_RENDERER_PREVIEW__?.getState()')
    if (state?.error) throw new Error(state.error)
    if (state?.ready) return
    await delay(20)
  }
  throw new Error('等待渲染器就绪超时。')
}

// The caller owns the current-window reference and app exit. Publishing the
// window inside createWindow lets its existing catch retain failure.png even
// when preparation, navigation, a later sample or result I/O throws here.
export async function runNativeSuite(suite, context) {
  if (!suite) return false
  const { manifest, samples, errors, blocked } = context
  const execution = { ...context }
  if (suite.open) {
    const opened = await suite.open(execution)
    execution.window = opened.window; execution.prepared = opened.prepared
  } else {
    // Awaited: a WebKit window opens its page asynchronously (webkit-suite.mjs).
    execution.window = await context.createWindow(suite.key)
    execution.prepared = await suite.prepare?.(execution)
  }
  const { window } = execution
  if (suite.query !== null) {
    await window.loadURL(`${manifest.url}/?${suite.query}`)
    await waitUntilReady(window.webContents)
  }
  // The machines that share a suite take its stages in turn, those its samples ask for (native-part.mjs); a sample of
  // any other is a stage by itself, and in a suite shared `inTurns` those samples are what the machines take.
  const shared = suite.shares || suite.inTurns
  const stage = stages(suite.key, shared ? nativePart() : { mine: () => true })
  execution.stage = stage
  for (const [index, fields] of suite.samples.entries()) {
    if (!suite.shares && !stage(`${index}:${Object.keys(fields).join(',')}`)) continue
    const sample = {}
    for (const [key, run] of Object.entries(fields)) sample[key] = await run(execution)
    // Push each completed sample now. Never lose an earlier successful stage
    // when a later one fails, nor publish half an object before all its fields.
    samples.push(sample)
  }
  const went = stage.done()
  const failures = { errors, blocked }
  if (suite.guardCalls) failures[suite.guardKey || 'calls'] = suite.guardCalls(execution)
  if (Object.values(failures).some(calls => calls.length)) throw new Error(JSON.stringify(failures))
  const reportValue = field => field === 'runtime' ? process.versions : field === 'pid' ? process.pid : manifest[field]
  const report = Object.fromEntries((suite.reportBefore || []).map(field => [field, reportValue(field)]))
  Object.assign(report, { samples, ...shared && { stages: went }, errors, blocked })
  for (const field of suite.report) report[field] = reportValue(field)
  await writeFile(manifest.result, JSON.stringify(report, null, 2))
  return true
}
