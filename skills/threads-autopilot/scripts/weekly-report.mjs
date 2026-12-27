#!/usr/bin/env node
// Weekly report from posts of the last 35 days.
//   node weekly-report.mjs data.json [--handle @you] [--json]
// data.json: { "week_end": "2026-12-10", "posts": [...], "queued": 6, "patrol": { "replies": 12, "views": 3400, "likes": 20 }, "events": [] }
import { parseArgs, readJson, emit } from './_args.mjs'
import { weeklyReport, renderWeeklyReport } from './lib/report.mjs'

const args = parseArgs(process.argv.slice(2))
if (!args._[0]) { console.error('usage: node weekly-report.mjs data.json [--handle @you] [--json]'); process.exit(2) }
const r = weeklyReport(readJson(args._[0]))
emit(args, args.json ? JSON.stringify(r, null, 2) + '\n' : renderWeeklyReport(r, typeof args.handle === 'string' ? args.handle : undefined))
