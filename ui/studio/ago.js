// How long ago something was, short, in `text` (the studio's words for it): the hours of the last day, then the days by
// the calendar, then the date.
const minute = 6e4, hour = 60, day = 24 * hour, far = 60
const dayOf = date => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / (day * minute)

export function ago(then, text, now = Date.now()) {
  const at = new Date(then), minutes = Math.round((now - at.getTime()) / minute)
  if (minutes < 1) return text.now
  if (minutes < hour) return text.minutes(minutes)
  if (minutes < day) return text.hours(Math.round(minutes / hour))
  const days = dayOf(new Date(now)) - dayOf(at)
  if (days < 2) return text.yesterday
  return days < far ? text.days(days) : text.date(at.getFullYear(), at.getMonth() + 1, at.getDate())
}
