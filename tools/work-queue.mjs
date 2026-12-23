// `work(item, lane)` for every item, `count` lanes at a time, each lane taking the next item as soon as it is free
// (#368): the native checks' lanes (tools/run-native-checks.mjs). The items that are to have it all to themselves
// (`alone`) go first, one after another.
export async function runQueue(items, count, alone, work) {
  for (const item of items.filter(alone)) await work(item, 0)
  const waiting = items.filter(item => !alone(item))
  await Promise.all(Array.from({ length: Math.min(count, waiting.length) }, async (_, lane) => {
    for (let item = waiting.shift(); item; item = waiting.shift()) await work(item, lane)
  }))
}
