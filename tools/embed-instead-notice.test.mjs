import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { creationFixture } from './creation-test-fixture.mjs'
import { createExternalClipboardContent, planUrlInsertion } from '../engine/index.js'
import { describeEdit } from '../engine/words.js'

// Pasted embed code whose site cannot be embedded becomes a bookmark. When the page then cannot be
// read either, both are said in one notice: before, the second took the first away at once and
// nothing told that the embed had become a bookmark (#761; one notice chosen by the user, 2026-12-22).
async function paste(source, bookmarkMetadata) {
  const url = 'https://example.invalid/embed'
  // As the host's clipboard gives it (src/new-editor/clipboard-external.js).
  const formats = { kind: 'external-content', placement: 'viewport-page', content: createExternalClipboardContent({ type: 'url', url, source }),
    notice: planUrlInsertion(url, { source }).notice }
  const f = await creationFixture({ clipboard: { read: async () => formats, write: async () => {} }, bookmarkMetadata })
  try {
    f.interaction.setInputContext({ owner: 'canvas' })
    const notices = [], note = () => { const now = f.interaction.state.get().lastNotice; if (now && now !== notices.at(-1)) notices.push(now) }
    assert.equal((await f.interaction.runAction('paste')).status, 'applied')
    note()
    for (let i = 0; i < 40 && f.interaction.state.get().bookmarkJobs?.length; i++) await new Promise(done => setTimeout(done, 5))
    note()
    return notices.map(said => [describeEdit(said, 'zh-cn'), describeEdit(said, 'en')])
  } finally { f.close() }
}
const refused = code => async () => { throw Object.assign(new Error(code), { code }) }
const soon = work => async () => { await new Promise(done => setTimeout(done, 30)); return work() }

const became = ['此网址已作为书签插入；只有支持的 HTTPS 服务可以嵌入。', 'This address was added as a bookmark; only supported HTTPS services can be embedded.']
const both = ['这个网站不能嵌入，已放成书签；网页的标题和图片没读到。', 'This site can’t be embedded, so it was added as a bookmark. The page’s title and images couldn’t be read.']

test('嵌入代码放成了书签、网页又立刻读不到：最后留下的一句把两件事都说到', async () => {
  for (const code of ['target_not_public', 'metadata_timeout', 'upstream_failed']) {
    assert.deepEqual((await paste('iframe', { fetchMetadata: refused(code) })).at(-1), both, code)
  }
})

test('网页读得慢才失败：先说放成了书签，再换成两件事都说到的那句', async () => {
  assert.deepEqual(await paste('iframe', { fetchMetadata: soon(refused('upstream_failed')) }), [became, both])
})

test('网页读到了：只说放成了书签；贴的是普通网址：读不到照旧只说为什么', async () => {
  const read = async url => ({ title: '合成标题', description: '', url })
  assert.deepEqual(await paste('iframe', { fetchMetadata: read }), [became])
  assert.deepEqual((await paste('url', { fetchMetadata: refused('target_not_public') })).map(([zh]) => zh), ['此网址不在公开网络上，不能读取信息。'])
})

test('网页的字读到了、图片没存下或只读到一部分：也接在「已放成书签」后面说，不把它盖掉', async () => {
  const prepared = media => ({ prepareMetadata: async url => ({ metadata: { title: '合成标题', description: '', url }, media, release: () => {} }) })
  const last = async media => (await paste('iframe', prepared(media))).at(-1)
  assert.deepEqual(await last(null), ['这个网站不能嵌入，已放成书签；书签文字已读取，图片未能保存。',
    'This site can’t be embedded, so it was added as a bookmark. The bookmark’s text was read, but its images couldn’t be saved.'])
  assert.deepEqual(await last({ image: { status: 'failed' }, favicon: { status: 'absent' } }), ['这个网站不能嵌入，已放成书签；书签文字已读取，部分图片未能读取。',
    'This site can’t be embedded, so it was added as a bookmark. The bookmark’s text was read, but some of its images couldn’t be.'])
})
