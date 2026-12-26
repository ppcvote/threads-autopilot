// Content calendar: dates, weekdays and publish times are computed here so the
// model never does date arithmetic. Topics are spread by performance weight.

import { localIso, WEEKDAYS_ZH, round, OPENING_LABELS_ZH } from './text.mjs'

export const DENSITIES = Object.freeze({
  // Meta suggests at least 2 to 5 posts a week for building an audience
  light: { label: '輕量（每週 3 篇）', weekdays: [2, 4, 6], perDay: 1 },
  standard: { label: '標準（每天 1 篇）', weekdays: [0, 1, 2, 3, 4, 5, 6], perDay: 1 },
  active: { label: '積極（每天 2 篇）', weekdays: [0, 1, 2, 3, 4, 5, 6], perDay: 2 },
})

export const DEFAULT_TIMES = Object.freeze(['12:30', '21:00'])
const DEFAULT_OPENINGS = ['statement', 'scene', 'contrast', 'question', 'number', 'list']

function addDays(ymd, n) {
  const [y, m, d] = ymd.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d + n))
  return { ymd: t.toISOString().slice(0, 10), weekday: t.getUTCDay() }
}

// Largest-remainder allocation with at least one slot per pillar when there is room.
export function allocate(pillars, slots) {
  const list = pillars.map((p) => ({ name: p.name, weight: Math.max(0.01, Number(p.weight) || 1) }))
  if (!list.length) return []
  if (slots <= list.length) {
    return [...list].sort((a, b) => b.weight - a.weight).slice(0, slots).map((p) => ({ name: p.name, count: 1 }))
  }
  const floor = 1
  const remaining = slots - list.length * floor
  const total = list.reduce((s, p) => s + p.weight, 0)
  const raw = list.map((p) => ({ name: p.name, exact: (p.weight / total) * remaining }))
  const out = raw.map((r) => ({ name: r.name, count: floor + Math.floor(r.exact), frac: r.exact - Math.floor(r.exact) }))
  let left = slots - out.reduce((s, o) => s + o.count, 0)
  const order = [...out].sort((a, b) => b.frac - a.frac || a.name.localeCompare(b.name))
  for (let i = 0; left > 0; i = (i + 1) % order.length, left--) order[i].count++
  return out.map(({ name, count }) => ({ name, count }))
}

// Spreads pillars so the same one does not repeat back to back when avoidable.
export function spread(allocation) {
  const left = allocation.map((a) => ({ ...a }))
  const seq = []
  const total = left.reduce((s, a) => s + a.count, 0)
  let prev = null
  for (let i = 0; i < total; i++) {
    const candidates = left.filter((a) => a.count > 0).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    const pick = candidates.find((c) => c.name !== prev) || candidates[0]
    pick.count--
    seq.push(pick.name)
    prev = pick.name
  }
  return seq
}

// Turns topic statistics from voiceStats into pillar weights.
// Relative views are clamped so one lucky post cannot take over the calendar.
export function pillarsFromStats(topics) {
  return (topics || [])
    .filter((t) => t.key && t.key !== '其他')
    .map((t) => ({ name: t.key, weight: round(Math.min(2, Math.max(0.5, t.relative_views ?? 1)), 2) }))
}

// Picks posting times from your own hour statistics (voiceStats().hours).
// Only hours with enough posts count. Missing slots fall back to the defaults.
// An hour qualifies only with enough posts and views at or above your usual level.
// With fill:false you get only the data-backed times (or the defaults when there are none),
// which suits one post a day. With fill:true missing slots are topped up from the defaults.
export function bestTimes(hours, opts = {}) {
  const { n = 2, minCount = 3, minRelative = 0.9, fill = false } = opts
  const toMinutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
  const good = (hours || [])
    .filter((h) => h.count >= minCount && h.relative_views !== null && h.relative_views >= minRelative)
    .sort((a, b) => b.relative_views - a.relative_views || b.count - a.count)
    .slice(0, n)
    .map((h) => h.key)
  const fromData = good.length
  if (!good.length || fill) {
    for (const d of DEFAULT_TIMES) {
      if (good.length >= n) break
      if (!good.some((g) => Math.abs(toMinutes(g) - toMinutes(d)) < 90)) good.push(d)
    }
  }
  return { times: good.sort(), from_data: fromData }
}

// Opening types to rotate through, best first. Types that clearly underperform on
// your account are dropped as long as at least three types remain for variety.
export function openingsFromStats(openings, minRelative = 0.7) {
  const list = (openings || []).filter((o) => o.relative_views !== null)
  if (list.length < 3) return null
  const ranked = [...list].sort((a, b) => b.relative_views - a.relative_views)
  const keep = ranked.filter((o) => o.relative_views >= minRelative)
  const chosen = keep.length >= 3 ? keep : ranked.slice(0, 3)
  return chosen.map((o) => o.key)
}

export function makeCalendar(opts) {
  const days = Number(opts.days) || 14
  if (![14, 30].includes(days)) throw new Error('days must be 14 or 30')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(opts.start || ''))) throw new Error('start must be YYYY-MM-DD')
  const density = DENSITIES[opts.density || 'standard']
  if (!density) throw new Error('density must be light, standard or active')
  const timeZone = opts.timeZone || 'Asia/Taipei'
  const timesGiven = Array.isArray(opts.times) && opts.times.length > 0
  const times = (timesGiven ? opts.times : DEFAULT_TIMES).map((t) => String(t).trim())
  for (const t of times) if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) throw new Error(`invalid time ${t}`)
  const pillars = (opts.pillars && opts.pillars.length ? opts.pillars : [{ name: '（題材待定）', weight: 1 }])
  const openings = (opts.openings && opts.openings.length ? opts.openings : DEFAULT_OPENINGS)

  const raw = []
  for (let i = 0; i < days; i++) {
    const { ymd, weekday } = addDays(opts.start, i)
    if (!density.weekdays.includes(weekday)) continue
    for (let k = 0; k < density.perDay; k++) {
      // one post a day alternates between the given times, two a day uses both
      const time = density.perDay === 1 ? times[raw.length % times.length] : times[k % times.length]
      raw.push({ date: ymd, weekday, time })
    }
  }

  const allocation = allocate(pillars, raw.length)
  const sequence = spread(allocation)
  const slots = raw.map((s, i) => ({
    n: i + 1,
    date: s.date,
    weekday: WEEKDAYS_ZH[s.weekday],
    time: s.time,
    publish_at: localIso(timeZone, s.date, s.time),
    pillar: sequence[i],
    opening: openings[i % openings.length],
    opening_label: OPENING_LABELS_ZH[openings[i % openings.length]] || openings[i % openings.length],
    status: 'todo',
  }))

  return {
    meta: {
      start: opts.start,
      end: addDays(opts.start, days - 1).ymd,
      days,
      density: opts.density || 'standard',
      density_label: density.label,
      time_zone: timeZone,
      times,
      times_source: timesGiven ? (opts.timesSource || '你的帳號資料') : '預設值，還沒有你的時段資料',
      slot_count: slots.length,
      pillars: allocation,
      weights_source: opts.weightsSource || (opts.pillars && opts.pillars.some((p) => p.weight && p.weight !== 1) ? '照成效加權' : '平均分配，沒有成效資料'),
      openings: openings.map((o) => OPENING_LABELS_ZH[o] || o),
      openings_source: opts.openings && opts.openings.length ? (opts.openingsSource || '照你帳號的成效，表現明顯較差的開頭不排') : '預設輪替，還沒有成效資料',
    },
    slots,
  }
}

export function renderCalendarMarkdown(cal, title = '內容日曆') {
  const m = cal.meta
  const L = []
  L.push(`# ${title}（${m.days} 天）`)
  L.push('')
  L.push(`期間 ${m.start} 到 ${m.end}。${m.density_label}，共 ${m.slot_count} 篇。時區 ${m.time_zone}。`)
  L.push(`發文時段：${m.times.join('、')}（${m.times_source}）。`)
  L.push(`題材配比：${m.pillars.map((p) => `${p.name} ${p.count} 篇`).join('、')}（${m.weights_source}）。`)
  L.push(`開頭輪替：${m.openings.join('、')}（${m.openings_source}）。`)
  L.push('')
  L.push('| # | 日期 | 星期 | 時間 | 題材 | 開頭類型 | 這篇要講什麼 | 狀態 |')
  L.push('|---|---|---|---|---|---|---|---|')
  for (const s of cal.slots) {
    L.push(`| ${s.n} | ${s.date} | ${s.weekday} | ${s.time} | ${s.pillar} | ${s.opening_label} | ${s.idea || ''} | ${s.status === 'todo' ? '待寫' : s.status} |`)
  }
  L.push('')
  L.push('同一種開頭不連續出現。題材照成效分配，但每個題材至少一篇。表格裡的日期與星期是程式算的。')
  return L.join('\n') + '\n'
}
