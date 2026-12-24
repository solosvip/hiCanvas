// The time this service has been awake, in milliseconds: a computer that slept all night has not aged what
// the service keeps for its pages (#854). Whoever counts by it reads it at least once a minute (as
// content-host.mjs does), so a longer gap between two readings was sleep and is left out, as is a clock set back.
export function awakeTime({ now = Date.now, longest = 120000 } = {}) {
  let last = now(), total = 0
  return () => {
    const time = now(), passed = time - last
    last = time
    if (passed > 0 && passed <= longest) total += passed
    return total
  }
}
