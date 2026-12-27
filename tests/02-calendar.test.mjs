// Scenario 2: plan 14 (or 30) days.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeCalendar, allocate, spread, bestTimes, openingsFromStats, pillarsFromStats, renderCalendarMarkdown } from '../skills/threads-autopilot/scripts/lib/calendar.mjs'
import { localIso, tzOffsetMinutes } from '../skills/threads-autopilot/scripts/lib/text.mjs'

const pillars = [{ name: '職涯', weight: 1.51 }, { name: '設計觀念', weight: 0.78 }, { name: '工具', weight: 0.54 }]

test('14 days, one post a day: 14 slots with correct dates and weekdays', () => {
  const cal = makeCalendar({ start: '2026-12-11', days: 14, density: 'standard', pillars, times: ['21:00', '22:00'] })
  assert.equal(cal.slots.length, 14)
  assert.equal(cal.meta.end, '2026-12-24')
  // 2026-12-11 is a Friday, 2026-12-14 a Monday (checked with `date -d`)
  assert.equal(cal.slots[0].date, '2026-12-11')
  assert.equal(cal.slots[0].weekday, '週五')
  assert.equal(cal.slots[3].date, '2026-12-14')
  assert.equal(cal.slots[3].weekday, '週一')
  for (const s of cal.slots) {
    const d = new Date(`${s.date}T00:00:00Z`).getUTCDay()
    assert.equal(s.weekday, ['週日', '週一', '週二', '週三', '週四', '週五', '週六'][d])
  }
})

test('publish_at is ISO 8601 with the account offset and round-trips', () => {
  const cal = makeCalendar({ start: '2026-12-11', days: 14, density: 'standard', pillars, times: ['21:00'] })
  assert.equal(cal.slots[0].publish_at, '2026-12-11T21:00:00+08:00')
  assert.equal(new Date(cal.slots[0].publish_at).toISOString(), '2026-12-11T13:00:00.000Z')
  for (const s of cal.slots) assert.match(s.publish_at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00[+-]\d{2}:\d{2}$/)
})

test('other time zones and daylight saving are handled', () => {
  assert.equal(localIso('America/New_York', '2026-07-01', '09:00'), '2026-07-01T09:00:00-04:00')
  assert.equal(localIso('America/New_York', '2026-12-11', '09:00'), '2026-12-11T09:00:00-05:00')
  assert.equal(tzOffsetMinutes('Asia/Taipei', new Date('2026-12-11T00:00:00Z')), 480)
})

test('topics follow performance weights, every topic keeps at least one slot', () => {
  const cal = makeCalendar({ start: '2026-12-11', days: 14, density: 'standard', pillars })
  const count = Object.fromEntries(cal.meta.pillars.map((p) => [p.name, p.count]))
  assert.equal(count['職涯'] + count['設計觀念'] + count['工具'], 14)
  assert.ok(count['職涯'] > count['設計觀念'] && count['設計觀念'] > count['工具'])
  assert.ok(count['工具'] >= 1)
  const lopsided = allocate([{ name: 'a', weight: 100 }, { name: 'b', weight: 0.01 }], 6)
  assert.equal(lopsided.find((p) => p.name === 'b').count, 1)
})

test('the same topic and the same opening never sit back to back', () => {
  const cal = makeCalendar({ start: '2026-12-11', days: 30, density: 'active', pillars })
  assert.equal(cal.slots.length, 60)
  for (let i = 1; i < cal.slots.length; i++) {
    assert.notEqual(cal.slots[i].opening, cal.slots[i - 1].opening)
  }
  const seq = spread([{ name: 'a', count: 3 }, { name: 'b', count: 3 }, { name: 'c', count: 2 }])
  for (let i = 1; i < seq.length; i++) assert.notEqual(seq[i], seq[i - 1])
})

test('densities: light is 3 a week on Tue, Thu, Sat. active is 2 a day', () => {
  const light = makeCalendar({ start: '2026-12-11', days: 14, density: 'light', pillars })
  assert.equal(light.slots.length, 6)
  assert.ok(light.slots.every((s) => ['週二', '週四', '週六'].includes(s.weekday)))
  const active = makeCalendar({ start: '2026-12-11', days: 14, density: 'active', pillars, times: ['12:30', '21:00'] })
  assert.equal(active.slots.length, 28)
  assert.deepEqual([active.slots[0].time, active.slots[1].time], ['12:30', '21:00'])
})

test('without data it says the times are defaults and topics are spread evenly', () => {
  const cal = makeCalendar({ start: '2026-12-11', days: 14, density: 'standard', pillars: [{ name: 'a' }, { name: 'b' }] })
  assert.deepEqual(cal.meta.times, ['12:30', '21:00'])
  assert.match(cal.meta.times_source, /預設值/)
  assert.match(cal.meta.weights_source, /平均分配/)
  assert.deepEqual(cal.meta.pillars.map((p) => p.count), [7, 7])
})

test('best times come from your own hours and skip weak or thin hours', () => {
  const hours = [
    { key: '09:00', count: 3, relative_views: 0.2 },
    { key: '12:00', count: 5, relative_views: 0.63 },
    { key: '21:00', count: 7, relative_views: 1.51 },
    { key: '22:00', count: 3, relative_views: 1.66 },
    { key: '23:00', count: 1, relative_views: 3.0 },
  ]
  assert.deepEqual(bestTimes(hours), { times: ['21:00', '22:00'], from_data: 2 })
  assert.deepEqual(bestTimes([{ key: '20:00', count: 10, relative_views: 1.38 }, { key: '10:00', count: 7, relative_views: 0.25 }]), { times: ['20:00'], from_data: 1 })
  assert.deepEqual(bestTimes([{ key: '20:00', count: 10, relative_views: 1.38 }], { fill: true }), { times: ['12:30', '20:00'], from_data: 1 })
  assert.deepEqual(bestTimes([]), { times: ['12:30', '21:00'], from_data: 0 })
})

test('weak opening types are dropped, at least three stay, weights are clamped', () => {
  const openings = [
    { key: 'scene', relative_views: 1.71 }, { key: 'contrast', relative_views: 1.37 }, { key: 'number', relative_views: 1.51 },
    { key: 'question', relative_views: 0.95 }, { key: 'statement', relative_views: 0.54 }, { key: 'list', relative_views: 0.28 },
  ]
  assert.deepEqual(openingsFromStats(openings), ['scene', 'number', 'contrast', 'question'])
  assert.equal(openingsFromStats([{ key: 'a', relative_views: 0.2 }, { key: 'b', relative_views: 0.1 }, { key: 'c', relative_views: 0.3 }]).length, 3)
  assert.equal(openingsFromStats([{ key: 'a', relative_views: null }]), null)
  const w = pillarsFromStats([{ key: '爆紅', relative_views: 9 }, { key: '冷門', relative_views: 0.1 }, { key: '其他', relative_views: 1 }])
  assert.deepEqual(w, [{ name: '爆紅', weight: 2 }, { name: '冷門', weight: 0.5 }])
})

test('rejects bad input instead of guessing', () => {
  assert.throws(() => makeCalendar({ start: '2026/12/11', days: 14 }), /YYYY-MM-DD/)
  assert.throws(() => makeCalendar({ start: '2026-12-11', days: 10 }), /14 or 30/)
  assert.throws(() => makeCalendar({ start: '2026-12-11', days: 14, times: ['25:00'] }), /invalid time/)
  assert.throws(() => makeCalendar({ start: '2026-12-11', days: 14, density: 'crazy' }), /density/)
})

test('30 days crosses the year end correctly and renders a table', () => {
  const cal = makeCalendar({ start: '2026-12-11', days: 30, density: 'standard', pillars })
  assert.equal(cal.slots.length, 30)
  assert.equal(cal.meta.end, '2027-01-09')
  assert.equal(cal.slots[21].date, '2027-01-01')
  assert.equal(cal.slots[21].weekday, '週五')
  const md = renderCalendarMarkdown(cal)
  assert.match(md, /\| 22 \| 2027-01-01 \| 週五 \|/)
  assert.doesNotMatch(md, /undefined|NaN/)
})
