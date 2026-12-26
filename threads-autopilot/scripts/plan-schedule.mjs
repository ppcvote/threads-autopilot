#!/usr/bin/env node
// Prints the exact MindThread MCP calls for a batch of drafts. Calls nothing.
//   node plan-schedule.mjs request.json [--json]
// request.json: { "hasKey": true, "mode": "review" | "direct", "account_id": "...", "accounts": ["..."],
//   "drafts": [{ "text": "...", "publish_at": "2026-12-11T21:00:00+08:00" }], "times": ["12:30","21:00"],
//   "currentScheduleTimes": "09:00", "key": { "kind": "live", "scopes": { ... } }, "facts": [], "now": "...", "dryRun": true }
// Exit code 1 when the plan is blocked, 3 when it needs your confirmation first.
import { parseArgs, readJson, emit } from './_args.mjs'
import { planSchedule, planPatrol, planAutoReply, planPublishNow, planRead, renderPlan } from './lib/plan.mjs'

const args = parseArgs(process.argv.slice(2))
if (!args._[0]) { console.error('usage: node plan-schedule.mjs request.json [--json]'); process.exit(2) }
const req = readJson(args._[0])
const kind = req.kind || 'schedule'
const plan = kind === 'patrol' ? planPatrol(req)
  : kind === 'auto_reply' ? planAutoReply(req)
  : kind === 'publish_now' ? planPublishNow(req)
  : kind === 'voice' || kind === 'report' ? planRead(kind, req)
  : planSchedule(req)
emit(args, args.json ? JSON.stringify(plan, null, 2) + '\n' : renderPlan(plan))
process.exit((plan.blocked || []).length ? 1 : (plan.needs_confirm || []).length ? 3 : 0)
