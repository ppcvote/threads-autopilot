#!/usr/bin/env node
// Checks one draft against the Threads rules. Exit code 1 when something blocks.
//   node lint-post.mjs draft.txt [--facts facts.json] [--banned banned.json] [--recent statement,statement] [--json]
import { parseArgs, readJson, readText } from './_args.mjs'
import { lintPost } from './lib/lint.mjs'

const args = parseArgs(process.argv.slice(2))
if (!args._[0]) { console.error('usage: node lint-post.mjs draft.txt [--facts facts.json] [--banned banned.json] [--recent a,b] [--json]'); process.exit(2) }
const r = lintPost(readText(args._[0]), {
  facts: args.facts ? readJson(args.facts) : [],
  banned: args.banned ? readJson(args.banned) : [],
  recentOpenings: typeof args.recent === 'string' ? args.recent.split(',') : [],
})
if (args.json) console.log(JSON.stringify(r, null, 2))
else {
  console.log(`${r.ok ? '通過' : '沒過'}：${r.info.chars} 字，開頭類型「${r.info.opening_label}」，連結 ${r.info.links} 個，主題標籤 ${r.info.hashtags} 個。`)
  for (const e of r.errors) console.log(`[擋下] ${e.code}: ${e.message}`)
  for (const w of r.warnings) console.log(`[提醒] ${w.code}: ${w.message}`)
}
process.exit(r.ok ? 0 : 1)
