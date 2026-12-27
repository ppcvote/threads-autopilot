#!/usr/bin/env node
// Statistics behind a voice profile.
//   node voice-stats.mjs posts.json [--handle @you] [--topics topics.json] [--tz Asia/Taipei] [--json] [--out file]
// posts.json: a MindThread get_top_posts result, { posts: [...] }, or an array of posts or strings.
// topics.json: { "topic name": ["keyword", "keyword"] }
// --json prints the raw statistics (feed them to make-calendar.mjs --stats). --out writes UTF-8 to a file.
import { parseArgs, readJson, emit } from './_args.mjs'
import { voiceStats, renderVoiceStats } from './lib/voice.mjs'

const args = parseArgs(process.argv.slice(2))
if (!args._[0]) {
  console.error('usage: node voice-stats.mjs posts.json [--handle @you] [--topics topics.json] [--tz Asia/Taipei] [--json] [--out file]')
  process.exit(2)
}
const stats = voiceStats(readJson(args._[0]), { timeZone: typeof args.tz === 'string' ? args.tz : undefined, topics: args.topics ? readJson(args.topics) : undefined })
emit(args, args.json ? JSON.stringify(stats, null, 2) + '\n' : renderVoiceStats(stats, typeof args.handle === 'string' ? args.handle : undefined))
