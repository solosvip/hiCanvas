// What the machines of one round on GitHub share out among themselves (#918): one list, of which each takes the next thing
// whenever it has a lane free. Shared out beforehand, one that GitHub gave late or a slow one held up the round: the last
// has come forty seconds after the first, and the slowest needs twice as long as the quickest. Now it takes less.
//
// The machines cannot reach each other. What they have in common is the cache of GitHub's: of all that ask for a name
// there one gets it, and what goes under it can be a file that is only ever added to (an append blob). Each line added is
// answered with its place in the file, and no two get the same: the place is the number of the thing taken. The line is
// the machine's own number. So the file tells who took what: what a machine took though the answer was lost, and what one
// that is run again had taken before.
import { createHash } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'

const kind = createHash('sha256').update('hiCanvas round list 1').digest('hex')
const width = 4, ok = status => status >= 200 && status < 300
const line = part => `${part}`.padStart(width - 1) + '\n'

// One question and all of its answer. No connection, or no answer in time, is status 0.
async function ask(address, options) {
  try {
    const answer = await fetch(address, { ...options, signal: AbortSignal.timeout(5000) })
    return { status: answer.status, text: await answer.text(), place: answer.headers.get('x-ms-blob-append-offset') }
  } catch { return { status: 0, text: '' } }
}
const read = text => { try { return JSON.parse(text) } catch { return undefined } }

// GitHub's cache as its own cache action asks it, for `url` and `token`, which it gives to actions alone
// (.github/actions/cache-access).
function cacheOf({ url, token }) {
  const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' }
  const call = async (method, body) => {
    const address = `${url}twirp/github.actions.results.api.v1.CacheService/${method}`
    const { status, text } = await ask(address, { method: 'POST', headers, body: JSON.stringify({ version: kind, ...body }) })
    return status === 404 ? { ok: false } : ok(status) ? read(text) : undefined
  }
  return {
    // Where to put what goes under `key`: for the first that asks, nothing for any other.
    reserve: async key => (await call('CreateCacheEntry', { key }))?.signed_upload_url,
    finish: async (key, size) => Boolean((await call('FinalizeCacheEntryUpload', { key, size_bytes: `${size}` }))?.ok),
    // Where to read it, once it is finished; null for one that is not there, undefined without an answer. A longer name
    // beginning with `key` would be found as well.
    find: async key => {
      const found = await call('GetCacheEntryDownloadURL', { key, restore_keys: [] })
      return found && (found.ok && found.matched_key === key ? found.signed_download_url : null)
    },
  }
}
const put = async (address, blob, body) => ok((await ask(address, { method: 'PUT', headers: { 'x-ms-blob-type': blob }, body })).status)
const add = (address, text) => ask(`${address}&comp=appendblock`, { method: 'PUT', body: text })

// The list of round `run` for its machine number `part`: `items`, and `mine`, handing out what this machine is to run, one
// after another as they are asked for. The first machine to get here makes the list, of its `items`; for the others that
// one counts. Null if GitHub does not play along: then each runs a share of its own. In a later `attempt` a machine has
// what it took the time before; what that was must be known, or it is no use to run it again.
export async function joinRound({ url, token, run, attempt = 1, part, items, patience = 10000, pauses = [0, 500, 2000] }) {
  const cache = cacheOf({ url, token }), name = (what, at) => `round-${run}-${at}-${what}`
  async function patiently(what, trying) {
    for (const pause of pauses) {
      await delay(pause)
      const got = await trying()
      if (got !== undefined) return got
    }
    throw new Error(`${what}，试了 ${pauses.length} 次都没成。没跑完的不能当作跑完：重跑这一台。`)
  }
  const listOf = async at => {
    const address = await cache.find(name('list', at))
    return address ? read((await ask(address)).text) : address
  }
  async function make() {
    const place = await cache.reserve(name('list', attempt)), adds = place && await cache.reserve(name('lines', attempt))
    // An empty file is not finished: the first line is nobody's.
    const begun = adds && await put(adds, 'AppendBlob', '') && ok((await add(adds, line(0))).status) && await cache.finish(name('lines', attempt), width)
    const list = { items, adds }, text = JSON.stringify(list)
    return begun && await put(place, 'BlockBlob', text) && await cache.finish(name('list', attempt), Buffer.byteLength(text)) ? list : null
  }
  // What this machine has taken until now of the list of attempt `at`, and whether some of it is still to be taken.
  const look = (list, at) => patiently('看不到这一轮里谁领了什么', async () => {
    const address = await cache.find(name('lines', at)), { status, text } = address ? await ask(address) : {}
    if (!ok(status)) return
    const takers = text.split('\n').slice(1, -1).map(Number)
    return { mine: list.items.filter((_, i) => takers[i] === part), left: takers.length < list.items.length }
  })
  async function* hand(list) {
    const next = () => patiently('领不到下一项', async () => {
      const { status, place } = await add(list.adds, line(part))
      return ok(status) && place ? list.items[Number(place) / width - 1] ?? null : undefined
    })
    const had = new Set()
    for (let item = await next(); item !== null; item = await next()) {
      had.add(item)
      yield item
    }
    const { mine, left } = await look(list, attempt)
    if (left) throw new Error('这一轮的单子还没领完，却说没有下一项了。')
    yield* mine.filter(item => !had.has(item))
  }

  for (let at = attempt - 1; at > 0; at--) {
    const former = await patiently('看不到这一轮上一次的单子', () => listOf(at))
    if (!former) continue
    const { mine, left } = await look(former, at)
    // Of one that was not taken to its end nobody knows who would run the rest: all of it anew.
    if (left) break
    return { items: former.items, mine }
  }
  const end = Date.now() + patience
  let list = await listOf(attempt) || await make()
  while (!list && Date.now() < end) {
    await delay(250)
    list = await listOf(attempt)
  }
  if (!list && attempt > 1) throw new Error('重跑时建不成这一轮的单子，也不知道这一台上一次领了什么。整轮重新开始。')
  return list ? { items: list.items, mine: hand(list) } : null
}
