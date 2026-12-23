import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import { startInteractionPreview } from './renderer-preview/service.mjs'

// A person's preview follows the files, through the client Vite puts in its page. A check's gets its page bundled
// (page-bundle.mjs), without that client: nothing written while it runs can reload it, and nothing is watched.
test('交互预览：人看的跟着文件改动更新；自动检查的页面打好了包，没有热更新，也不监听文件', { timeout: 60000 }, async () => {
  const dir = await mkdtemp(join(fileURLToPath(new URL('../.scratch/', import.meta.url)), 'interaction-watch-'))
  const open = async (name, options, enough) => {
    const preview = await startInteractionPreview({ dataDir: join(dir, name), ...options })
    try {
      const page = await (await fetch(preview.url)).text(), end = Date.now() + 15000
      while (preview.getWatchedPaths().length < enough && Date.now() < end) await delay(50)
      return { page, watched: preview.getWatchedPaths().length }
    } finally { await preview.close() }
  }
  try {
    const manual = await open('manual', {}, 1), automated = await open('automated', { watch: false }, 0)
    assert.match(manual.page, /\/@vite\/client/, '默认预览没有热更新，本次对照无效。')
    assert.ok(manual.watched > 0, '默认人工预览没有实际监听文件。')
    assert.doesNotMatch(automated.page, /\/@vite\/client/, '自动检查的页面还会被热更新重载。')
    assert.equal(automated.watched, 0, '自动检查仍存在文件监听。')
  } finally { await rm(dir, { recursive: true, force: true }) }
})

test('原生自动检查的入口显式关闭预览文件监听', async () => {
  // Derive the entries instead of listing them: a new native check (as #128's
  // snapping-check once was) is covered the moment it starts a preview. Only the
  // two hosts' own command lines are manual previews and keep watching.
  const tools = fileURLToPath(new URL('.', import.meta.url)), manual = ['renderer-preview.mjs', 'renderer-preview/service.mjs']
  const files = (await readdir(tools, { recursive: true })).filter(file => file.endsWith('.mjs') && !file.endsWith('.test.mjs') && !manual.includes(file))
  const entries = []
  for (const file of files) if (/\bstart(?:Interaction|Renderer)Preview\s*\(/.test(await readFile(join(tools, file), 'utf8'))) entries.push(relative(tools, join(tools, file)))
  for (const known of ['renderer-smoke.mjs', 'renderer-preview/snapping-check.mjs', 'renderer-preview/handles-check.mjs']) {
    assert.ok(entries.includes(known), `没有找到 ${known}，入口扫描失效。`)
  }
  for (const entry of entries) {
    const source = await readFile(join(tools, entry), 'utf8')
    const calls = [...source.matchAll(/\bstart(?:Interaction|Renderer)Preview\s*\(\s*\{([\s\S]*?)\}\s*\)/g)]
    assert.equal(calls.length, 1, `${entry} 的预览调用变化，请重新核对隔离配置。`)
    assert.match(calls[0][1], /\bwatch\s*:\s*false\b/, `${entry} 没有关闭自动检查的文件监听。`)
  }
})
