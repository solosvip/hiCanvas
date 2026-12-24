// `work(item, lane)` for every one of `items`, `count` lanes at a time, each lane taking the next item as soon as it is
// free (#368): the native checks' lanes (tools/run-native-checks.mjs). `items` is a list, or what hands them out as they are
// asked for (tools/round-list.mjs, #918). When that breaks off, what the other lanes are at is still done.
export async function runQueue(items, count, work) {
  const hand = items[Symbol.asyncIterator]?.() ?? items[Symbol.iterator]()
  const lanes = await Promise.allSettled(Array.from({ length: Math.min(count, items.length ?? count) }, async (_, lane) => {
    for (let next = await hand.next(); !next.done; next = await hand.next()) await work(next.value, lane)
  }))
  const broken = lanes.find(lane => lane.status === 'rejected')
  if (broken) throw broken.reason
}
