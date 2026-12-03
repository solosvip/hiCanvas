// `work(item, lane)` for every item, `count` lanes at a time, each lane taking the next item
// as soon as it is free (#368). The local native checks' lanes (tools/run-native-checks.mjs)
// and the coverage helper's fetches of the files a page ran (tools/renderer-preview/coverage-helper.mjs)
// both run through it.
export async function runQueue(items, count, work) {
  const waiting = [...items]
  await Promise.all(Array.from({ length: Math.min(count, items.length) }, async (_, lane) => {
    for (let item = waiting.shift(); item; item = waiting.shift()) await work(item, lane)
  }))
}
