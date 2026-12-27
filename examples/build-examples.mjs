#!/usr/bin/env node
// Rebuilds every generated file under examples/ from the fictional fixtures and
// the hand-written drafts. Run with: node examples/build-examples.mjs
// Add --check to compare with the files on disk instead of writing (used by the tests).

import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { ACCOUNTS, TIME_ZONE } from './_fixtures.mjs'
import { localIso } from '../skills/threads-autopilot/scripts/lib/text.mjs'
import { voiceStats, renderVoiceStats } from '../skills/threads-autopilot/scripts/lib/voice.mjs'
import { makeCalendar, renderCalendarMarkdown, pillarsFromStats, bestTimes, openingsFromStats } from '../skills/threads-autopilot/scripts/lib/calendar.mjs'
import { planSchedule, planPatrol, planAutoReply, planRead, renderPlan } from '../skills/threads-autopilot/scripts/lib/plan.mjs'
import { weeklyReport, renderWeeklyReport } from '../skills/threads-autopilot/scripts/lib/report.mjs'
import { checkDraftPack } from '../skills/threads-autopilot/scripts/lib/lint.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
export const DEMO_NOW = '2026-12-10T18:00:00+08:00'
export const DEMO_START = '2026-12-11'
const BANNER = '> 這是虛構示範。人物、店家、貼文與數字都不是真的。\n\n'

const SETUP = {
  'personal-brand': { density: 'standard', key: { kind: 'live', scopes: preset('standard') }, currentScheduleTimes: '09:00,12:30' },
  'small-shop': { density: 'light', key: null, currentScheduleTimes: undefined },
  'professional-service': { density: 'standard', key: { kind: 'live', scopes: preset('conservative') }, currentScheduleTimes: '08:30,21:00' },
}

function preset(name) {
  const s = {
    read: 'allow', 'content:write': 'allow', 'content:schedule': 'allow', 'content:publish_now': 'ask',
    'patrol:reply_send': 'ask', 'patrol:cloud_enable': 'ask', 'patrol:browser_command': 'ask',
    'accounts:connect': 'ask', 'accounts:guardrails': 'ask', 'webhooks:write': 'allow',
  }
  if (name === 'conservative') s['content:schedule'] = 'ask'
  return s
}

export function postsJson(key) {
  const a = ACCOUNTS[key]
  const rows = a.posts.map(([text, views, likes, replies, reposts, quotes, date, time], i) => {
    const engagement = likes + replies + reposts + quotes
    return {
      post_id: `demo_${key}_${String(i + 1).padStart(2, '0')}`,
      text,
      published_at: new Date(localIso(TIME_ZONE, date, time)).toISOString(),
      views, likes, replies, reposts, quotes, engagement,
      engagement_rate: views ? Math.round((engagement / views) * 10000) / 10000 : null,
      metrics_fetched_at: new Date(DEMO_NOW).toISOString(),
    }
  }).sort((x, y) => y.views - x.views).map((p, i) => ({ rank: i + 1, ...p }))
  return {
    ok: true,
    data: { account_id: a.account_id, username: a.handle.replace('@', ''), metric: 'views', days: 90, count: rows.length, posts: rows, source: 'fictional_demo', posts_considered: rows.length },
  }
}

export function buildAll() {
  const files = {}
  for (const [key, a] of Object.entries(ACCOUNTS)) {
    const dir = key
    const setup = SETUP[key]
    const posts = postsJson(key)
    files[`${dir}/posts.json`] = JSON.stringify(posts, null, 2) + '\n'
    files[`${dir}/topics.json`] = JSON.stringify(a.topics, null, 2) + '\n'
    files[`${dir}/facts.json`] = JSON.stringify(a.facts, null, 2) + '\n'

    const stats = voiceStats(posts, { timeZone: TIME_ZONE, topics: a.topics })
    files[`${dir}/voice-stats.md`] = BANNER + renderVoiceStats(stats, a.handle)

    const pillars = pillarsFromStats(stats.topics)
    const bt = bestTimes(stats.hours, { fill: setup.density === 'active' })
    const cal = makeCalendar({
      start: DEMO_START, days: 14, density: setup.density, pillars, times: bt.times, timeZone: TIME_ZONE, openings: openingsFromStats(stats.openings),
      timesSource: bt.from_data ? '你的帳號資料：觀看不低於平常、而且至少 3 篇的時段' : '預設值，還沒有你的時段資料',
      weightsSource: '照成效加權，相對觀看的上下限是 0.5 到 2',
    })

    const draftsPath = join(HERE, dir, 'drafts.json')
    let drafts = []
    if (existsSync(draftsPath)) {
      const packs = JSON.parse(readFileSync(draftsPath, 'utf8')).drafts
      for (const p of packs) {
        const slot = cal.slots.find((s) => s.n === p.slot)
        if (slot) slot.idea = p.idea
        const check = checkDraftPack(p, { facts: a.facts, banned: a.banned })
        if (!check.ok) throw new Error(`${dir} draft for slot ${p.slot}: ${check.problems.join(' ')}`)
        drafts.push({ text: p.text, publish_at: slot.publish_at })
      }
      files[`${dir}/drafts.md`] = renderDrafts(a, packs, cal)
    }
    files[`${dir}/calendar-14d.json`] = JSON.stringify(cal, null, 2) + '\n'
    files[`${dir}/calendar-14d.md`] = BANNER + renderCalendarMarkdown(cal, `${a.handle} 內容日曆`)

    if (drafts.length) {
      const common = {
        account_id: a.account_id, accounts: [a.account_id], drafts, times: cal.meta.times,
        currentScheduleTimes: setup.currentScheduleTimes, facts: a.facts, banned: a.banned,
        now: DEMO_NOW, timeZone: TIME_ZONE, dryRun: true,
      }
      let out = ''
      if (key === 'personal-brand') {
        out += '# 乾跑：先看要讀什麼資料\n\n```\n' + renderPlan(planRead('voice', { hasKey: true, account_id: a.account_id })) + '```\n\n'
        out += '# 乾跑：把 3 篇放進審核佇列（預設流程，標準金鑰）\n\n```\n' + renderPlan(planSchedule({ ...common, hasKey: true, mode: 'review', key: setup.key })) + '```\n'
      } else if (key === 'small-shop') {
        out += '# 乾跑：沒有 MindThread 連線時的降級\n\n```\n' + renderPlan(planSchedule({ ...common, hasKey: false })) + '```\n\n'
        out += '# 乾跑：沒有連線時想開海巡\n\n```\n' + renderPlan(planPatrol({ hasKey: false, account_id: a.account_id, keywords: ['手沖咖啡', '咖啡豆'] })) + '```\n'
      } else {
        out += '# 乾跑：直接排程（保守金鑰，排程也先問你）\n\n```\n' + renderPlan(planSchedule({ ...common, hasKey: true, mode: 'direct', key: setup.key })) + '```\n\n'
        out += '# 乾跑：一句話開海巡（OAuth 連線）\n\n```\n' + renderPlan(planPatrol({ hasKey: true, connection: 'oauth', account_id: a.account_id, accounts: [a.account_id], keywords: ['記帳', '創業 報稅', '#開公司'], daily_cap: 10, plan: a.plan, key: setup.key })) + '```\n\n'
        out += '# 乾跑：開自動回覆\n\n```\n' + renderPlan(planAutoReply({ hasKey: true, account_id: a.account_id, accounts: [a.account_id], enable: true, key: setup.key })) + '```\n'
      }
      files[`${dir}/schedule-dryrun.md`] = BANNER + out
    }

    const report = weeklyReport({ week_end: '2026-12-10', posts, queued: drafts.length, posts_per_day: setup.density === 'light' ? 3 / 7 : 1, time_zone: TIME_ZONE, events: [] })
    files[`${dir}/weekly-report.md`] = BANNER + renderWeeklyReport(report, a.handle)
  }
  return files
}

function renderDrafts(a, packs, cal) {
  const L = [BANNER.trim(), '', `# ${a.handle} 寫文示範`, '', `${a.who}。下面每一篇都先給 3 個不同類型的開頭，挑一個之後才寫全文，寫完過檢查腳本。`, '']
  for (const p of packs) {
    const slot = cal.slots.find((s) => s.n === p.slot)
    L.push(`## 第 ${p.slot} 格：${slot.date}（${slot.weekday}）${slot.time}，題材「${slot.pillar}」`, '')
    L.push(`這篇要講：${p.idea}`, '')
    L.push('三個開頭：', '')
    p.hooks.forEach((h, i) => L.push(`${i + 1}. ${h.text.replace(/\n/g, ' ')}`, `   對應：${h.why}`))
    L.push('', `挑第 ${p.chosen + 1} 個。全文：`, '', '```', p.text, '```', '')
  }
  return L.join('\n') + '\n'
}

function main() {
  const files = buildAll()
  const check = process.argv.includes('--check')
  let drift = 0
  for (const [rel, content] of Object.entries(files)) {
    const path = join(HERE, rel)
    if (check) {
      const disk = existsSync(path) ? readFileSync(path, 'utf8').replace(/\r\n/g, '\n') : null
      if (disk !== content) { console.log(`out of date: examples/${rel}`); drift++ }
    } else {
      writeFileSync(path, content)
      console.log(`wrote examples/${rel}`)
    }
  }
  if (check) { console.log(drift ? `${drift} file(s) out of date` : 'examples are up to date'); process.exit(drift ? 1 : 0) }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main()
