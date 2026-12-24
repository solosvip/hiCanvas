import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { setTimeout as delay } from 'node:timers/promises'
import { joinRound } from './round-list.mjs'

// GitHub's cache as far as a round's list uses it: a name goes to the first that asks for it, and what is put under it can
// be read once it is finished. `loses` names the additions, counted from 1, whose answer never arrives; `silent` once set
// answers nothing any more.
async function cache(t, { loses = [] } = {}) {
  const entries = new Map(), files = new Map(), self = { silent: false, added: 0 }
  const server = createServer(async (request, response) => {
    let body = ''
    for await (const part of request) body += part
    const { pathname, searchParams } = new URL(request.url, self.url), last = pathname.split('/').pop()
    const say = (status, text = '', headers = {}) => response.writeHead(status, headers).end(text)
    if (self.silent) return say(500)
    if (request.method === 'POST') {
      assert.equal(request.headers.authorization, 'Bearer pass')
      const { key, size_bytes: size } = JSON.parse(body), entry = entries.get(key)
      if (last === 'CreateCacheEntry') {
        if (entry) return say(409, '{"code":"already_exists"}')
        entries.set(key, { file: `file-${entries.size}` })
        return say(200, JSON.stringify({ ok: true, signed_upload_url: `${self.url}files/${entries.get(key).file}?sig=write` }))
      }
      if (last === 'FinalizeCacheEntryUpload') {
        entry.finished = Buffer.byteLength(files.get(entry.file)) === Number(size)
        return say(200, JSON.stringify({ ok: entry.finished }))
      }
      assert.equal(last, 'GetCacheEntryDownloadURL')
      const found = entry?.finished && { matched_key: key, signed_download_url: `${self.url}files/${entry.file}?sig=read` }
      return say(200, JSON.stringify({ ok: Boolean(found), ...found }))
    }
    if (request.method === 'GET') return searchParams.get('sig') === 'read' ? say(200, files.get(last)) : say(403)
    if (searchParams.get('comp') !== 'appendblock') { files.set(last, body); return say(201) }
    const place = files.get(last).length
    files.set(last, files.get(last) + body)
    return loses.includes(++self.added) ? response.destroy() : say(201, '', { 'x-ms-blob-append-offset': String(place) })
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => { server.closeAllConnections(); server.close() })
  self.url = `http://127.0.0.1:${server.address().port}/`
  self.join = (part, items, more) => joinRound({ url: self.url, token: 'pass', run: 7, part, items, pauses: [0, 1, 1], ...more })
  return self
}
const items = Array.from({ length: 24 }, (_, i) => `第${i + 1}项`)
async function takeAll({ mine }, pause = 0) {
  const taken = []
  for await (const item of mine) { taken.push(item); await delay(pause) }
  return taken
}

test('一轮的机器从同一张单子上领：先到的建单子，后来的用它的；每一项恰好一台领走，慢的领得少 (#918)', async t => {
  const { join } = await cache(t)
  const rounds = await Promise.all([1, 2, 30].map(part => join(part, items)))
  const late = await join(4, ['它自己挑出来的'])
  for (const round of [...rounds, late]) assert.deepEqual(round.items, items)
  const taken = await Promise.all([...rounds, late].map((round, i) => takeAll(round, i ? 1 : 40)))
  assert.deepEqual(taken.flat().sort(), [...items].sort())
  for (const list of taken) assert.deepEqual(list, items.filter(item => list.includes(item)), '各台都按单子的次序领')
  assert.ok(taken[0].length < taken[1].length, taken.map(list => list.length).join('、'))
})

test('领走了、回答却在路上丢了的那一项，最后由同一台补上，不会没人跑 (#918)', async t => {
  // The first addition is the line that is nobody's.
  const { join } = await cache(t, { loses: [3, 9] })
  const taken = await takeAll(await join(5, items))
  assert.deepEqual([...taken].sort(), [...items].sort())
  assert.deepEqual(taken.slice(-2), ['第2项', '第8项'])
})

test('重跑的机器跑它上次领的那些；上次没领完的单子不算数，重新领一遍 (#918)', async t => {
  const { join } = await cache(t)
  const [first, second] = await Promise.all((await Promise.all([1, 2].map(part => join(part, items)))).map(round => takeAll(round, 1)))
  assert.deepEqual(await takeAll(await join(2, ['现在挑出来的'], { attempt: 2 })), second)
  assert.deepEqual(await takeAll(await join(1, ['现在挑出来的'], { attempt: 3 })), first)
  assert.deepEqual(await takeAll(await join(3, ['现在挑出来的'], { attempt: 2 })), [], '上次什么都没领')

  const stopped = await join(1, items, { run: 8 })
  assert.equal((await stopped.mine.next()).value, '第1项')
  const again = await Promise.all([1, 2].map(part => join(part, items, { run: 8, attempt: 2 })))
  assert.deepEqual((await Promise.all(again.map(round => takeAll(round)))).flat().sort(), [...items].sort())
  // Nothing was left of the time before: all of it anew too.
  assert.deepEqual(await takeAll(await join(1, items, { run: 9, attempt: 2 })), items)
})

test('GitHub 不答话：头一次没有单子，各跑各的那份；重跑的、领到一半的报红，不当作跑完了 (#918)', async t => {
  const service = await cache(t), round = await service.join(1, items)
  assert.equal((await round.mine.next()).value, '第1项')
  service.silent = true
  await assert.rejects(round.mine.next(), /领不到下一项，试了 3 次都没成/)
  assert.equal(await service.join(1, items, { run: 8, patience: 0 }), null)
  await assert.rejects(service.join(1, items, { attempt: 2 }), /看不到这一轮上一次的单子/)
})
