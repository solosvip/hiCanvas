// Layouts of a page in Playwright's WebKit, counted as Chromium's Performance domain counts them
// (#622): the checks that guard against laying the page out again while the board moves ask the
// debugger for LayoutCount and LayoutDuration (seconds). WebKit has no such domain; its inspector's
// timeline records each layout, and those are counted here from when the counting starts.

// The timeline's records, nested by what each led to: how many were layouts, and how long they took.
export function countLayouts(record, into = { count: 0, seconds: 0 }) {
  if (record.type === 'Layout') {
    into.count++
    into.seconds += Math.max(0, (record.endTime ?? record.startTime) - record.startTime)
  }
  for (const child of record.children ?? []) countLayouts(child, into)
  return into
}

// Until all the layouts there were are in `count()`: after a frame, and then until a frame more adds none. On a busy
// machine the timeline's records come after the frame they are of, and were counted for what was measured next, or
// for nothing (#871). A page that keeps laying out is waited for `most` ms.
export async function counted(page, count, most = 1000) {
  const afterFrame = async () => {
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => setTimeout(done, 0))))
    await new Promise(done => setTimeout(done, 50))
    return count()
  }
  const until = Date.now() + most
  for (let last = await afterFrame(), next; (next = await afterFrame()) !== last && Date.now() < until;) last = next
}

// Over the inspector's session of a page (`session`, Playwright's own) and the page, which is asked
// to finish a frame before the counts are read: the timeline sends a frame's records once it is done.
export function layoutTimeline(session, page) {
  const total = { count: 0, seconds: 0 }
  let counting = false
  const recorded = ({ record }) => { countLayouts(record, total) }
  return {
    async start() {
      if (counting) return
      session.on('Timeline.eventRecorded', recorded)
      await session.send('Timeline.enable')
      await session.send('Timeline.setInstruments', { instruments: ['Timeline'] })
      await session.send('Timeline.start', {})
      counting = true
    },
    async stop() {
      if (!counting) return
      counting = false
      await session.send('Timeline.stop', {})
      session.off('Timeline.eventRecorded', recorded)
    },
    async metrics({ most = 1000 } = {}) {
      if (!counting) throw new Error('先发 Performance.enable，才数得到排版。')
      await counted(page, () => total.count, most)
      return { metrics: [{ name: 'LayoutCount', value: total.count }, { name: 'LayoutDuration', value: total.seconds }] }
    },
  }
}
