#!/usr/bin/env node
// 14 or 30 day content calendar with real dates and weekdays.
//
// The short way, straight from your voice statistics:
//   node voice-stats.mjs posts.json --topics topics.json --json --out stats.json
//   node make-calendar.mjs --start 2026-12-11 --days 14 --density standard --stats stats.json
// Topics, posting times and opening types then follow your own results.
//
// Or set things by hand:
//   node make-calendar.mjs --start 2026-12-11 --days 14 --density standard \
//     --pillars pillars.json --times 12:30,21:00 --openings scene,contrast,question [--tz Asia/Taipei] [--json]
// pillars.json: [{ "name": "題材", "weight": 1.3 }]  (weight = relative views from voice stats)
import { parseArgs, readJson, emit } from './_args.mjs'
import { makeCalendar, renderCalendarMarkdown, pillarsFromStats, bestTimes, openingsFromStats } from './lib/calendar.mjs'

const args = parseArgs(process.argv.slice(2))
if (!args.start) {
  console.error('usage: node make-calendar.mjs --start YYYY-MM-DD [--days 14|30] [--density light|standard|active] [--stats stats.json] [--pillars file] [--times HH:MM,HH:MM] [--openings a,b,c] [--tz zone] [--json] [--out file]')
  process.exit(2)
}
const density = args.density || 'standard'
const opts = {
  start: args.start,
  days: args.days ? Number(args.days) : 14,
  density,
  timeZone: typeof args.tz === 'string' ? args.tz : undefined,
}
if (args.stats) {
  const stats = readJson(args.stats)
  const pillars = pillarsFromStats(stats.topics)
  if (pillars.length) { opts.pillars = pillars; opts.weightsSource = '照成效加權，相對觀看的上下限是 0.5 到 2' }
  const bt = bestTimes(stats.hours, { fill: density === 'active' })
  opts.times = bt.times
  opts.timesSource = bt.from_data ? '你的帳號資料：觀看不低於平常、而且至少 3 篇的時段' : '預設值，還沒有你的時段資料'
  const openings = openingsFromStats(stats.openings)
  if (openings) opts.openings = openings
}
if (args.pillars) opts.pillars = readJson(args.pillars)
if (typeof args.times === 'string') { opts.times = args.times.split(','); opts.timesSource = '你指定的時段' }
if (typeof args.openings === 'string') { opts.openings = args.openings.split(','); opts.openingsSource = '你指定的開頭類型' }

const cal = makeCalendar(opts)
emit(args, args.json ? JSON.stringify(cal, null, 2) + '\n' : renderCalendarMarkdown(cal))
