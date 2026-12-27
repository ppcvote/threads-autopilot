#!/usr/bin/env node
// Dry-run demo: all six modes end to end on a fictional account.
// It prints every MindThread MCP tool the AI would call, with arguments.
// Nothing is sent anywhere: this script makes no network request at all.
//
//   node demo/run-demo.mjs            print to the terminal
//   node demo/run-demo.mjs > demo/demo-run.txt

import { readFileSync } from 'node:fs'
import { ACCOUNTS, TIME_ZONE } from '../examples/_fixtures.mjs'
import { postsJson, DEMO_NOW, DEMO_START } from '../examples/build-examples.mjs'
import { voiceStats, renderVoiceStats } from '../skills/threads-autopilot/scripts/lib/voice.mjs'
import { makeCalendar, renderCalendarMarkdown, pillarsFromStats, bestTimes, openingsFromStats } from '../skills/threads-autopilot/scripts/lib/calendar.mjs'
import { lintPost, checkDraftPack } from '../skills/threads-autopilot/scripts/lib/lint.mjs'
import { planSchedule, planPatrol, planAutoReply, planPublishNow, planRead, renderPlan, validateCall, loadSchema } from '../skills/threads-autopilot/scripts/lib/plan.mjs'
import { weeklyReport, renderWeeklyReport } from '../skills/threads-autopilot/scripts/lib/report.mjs'

const KEY = 'personal-brand'
const A = ACCOUNTS[KEY]
const standardKey = {
  kind: 'live',
  scopes: {
    read: 'allow', 'content:write': 'allow', 'content:schedule': 'allow', 'content:publish_now': 'ask',
    'patrol:reply_send': 'ask', 'patrol:cloud_enable': 'ask', 'accounts:connect': 'ask', 'accounts:guardrails': 'ask',
  },
}

let callCount = 0
let checked = 0
const out = (s = '') => process.stdout.write(s + '\n')
const title = (s) => out(`\n${'='.repeat(72)}\n${s}\n${'='.repeat(72)}`)
const say = (who, s) => out(`\n[${who}] ${s}`)
function show(plan) {
  for (const c of plan.calls || []) {
    callCount++
    const problems = validateCall(c)
    checked++
    if (problems.length) throw new Error(`demo produced an invalid call: ${problems.join(', ')}`)
  }
  out(renderPlan(plan).trimEnd())
}

const schema = loadSchema()
out('Threads Autopilot 乾跑 demo')
out(`示範帳號：${A.handle}（${A.who}）`)
out('這是虛構示範。人物、貼文與數字都不是真的。這支腳本不連網路，不呼叫任何工具，只印出會呼叫什麼。')
out(`工具定義快照：MindThread ${schema.server.name} ${schema.server.version}，${schema.tool_count} 個工具，${schema.fetched_at} 從線上 tools/list 取得。`)
out(`示範的現在時間：${DEMO_NOW}`)

// ---------------------------------------------------------------------------
title('模式 ① 學語氣')
say('你', '學我的 Threads 語氣。')
say('AI', '現在做「學語氣」。先讀你近 90 天的貼文與成效，這些都是唯讀。')
show(planRead('voice', { hasKey: true, account_id: A.account_id }))
say('AI', `讀到 ${A.posts.length} 篇。跑語氣統計：node scripts/voice-stats.mjs posts.json --handle ${A.handle} --topics topics.json`)
const posts = postsJson(KEY)
const stats = voiceStats(posts, { timeZone: TIME_ZONE, topics: A.topics })
out('')
out(renderVoiceStats(stats, A.handle).trimEnd())
say('AI', '歸納：具體場景與反差開頭的觀看最高，清單加連結的最低。職涯題材比工具題材好。晚上 9 點到 10 點最好。完整語氣檔見 examples/personal-brand/voice.md。')
say('AI', '可以用的事實與數字要你確認。你給了三條：' + A.facts.join('、') + '。寫文時只會用這三條裡的數字。')

// ---------------------------------------------------------------------------
title('模式 ② 內容日曆')
say('你', '排 14 天，明天開始，每天一篇。')
say('AI', '現在做「內容日曆」。題材照成效配比，時段用你帳號表現好的時段，日期由程式算。')
const pillars = pillarsFromStats(stats.topics)
const bt = bestTimes(stats.hours)
const cal = makeCalendar({
  start: DEMO_START, days: 14, density: 'standard', pillars, times: bt.times, timeZone: TIME_ZONE,
  openings: openingsFromStats(stats.openings),
  timesSource: '你的帳號資料：觀看不低於平常、而且至少 3 篇的時段',
  weightsSource: '照成效加權，相對觀看的上下限是 0.5 到 2',
})
const packs = JSON.parse(readFileSync(new URL(`../examples/${KEY}/drafts.json`, import.meta.url), 'utf8')).drafts
for (const p of packs) cal.slots.find((s) => s.n === p.slot).idea = p.idea
out('')
out(renderCalendarMarkdown(cal, `${A.handle} 內容日曆`).trimEnd())

// ---------------------------------------------------------------------------
title('模式 ③ 寫文')
say('你', '寫第一篇。')
const p1 = packs[0]
say('AI', `現在做「寫文」。第 1 格是 ${cal.slots[0].date}（${cal.slots[0].weekday}）${cal.slots[0].time}，題材「${cal.slots[0].pillar}」。先給你 3 個開頭：`)
p1.hooks.forEach((h, i) => out(`  ${i + 1}. ${h.text}\n     對應：${h.why}`))
say('你', '第 1 個。')
say('AI', '全文：')
out('')
out(p1.text.split('\n').map((l) => `  | ${l}`).join('\n'))
const lint = lintPost(p1.text, { facts: A.facts, banned: A.banned, recentOpenings: ['contrast', 'statement'] })
out('')
out(`檢查腳本：${lint.ok ? '通過' : '沒過'}。${lint.info.chars} 字，開頭類型「${lint.info.opening_label}」，連結 ${lint.info.links} 個，提醒 ${lint.warnings.length} 項。`)
if (!checkDraftPack(p1, { facts: A.facts, banned: A.banned }).ok) throw new Error('demo draft failed its own check')

say('AI', '對照：如果我照下面這樣寫，檢查腳本會擋下來，不會交給你。')
const bad = '在這個 AI 時代，我幫 300 位新人成功轉職，成功率 97%。\n完整攻略 https://example.com/guide\n留言告訴我你的看法'
out('')
out(bad.split('\n').map((l) => `  | ${l}`).join('\n'))
const badLint = lintPost(bad, { facts: A.facts, banned: A.banned })
out('')
for (const e of badLint.errors) out(`[擋下] ${e.code}: ${e.message}`)
for (const w of badLint.warnings) out(`[提醒] ${w.code}: ${w.message}`)

// ---------------------------------------------------------------------------
title('模式 ④ 排程發文')
say('你', '前三篇都可以，排進去。先乾跑給我看。')
say('AI', '現在做「排程發文」，乾跑模式。預設放進審核佇列，你核准才會發。計畫如下：')
const drafts = packs.map((p) => ({ text: p.text, publish_at: cal.slots.find((s) => s.n === p.slot).publish_at }))
const common = { hasKey: true, account_id: A.account_id, accounts: [A.account_id], drafts, facts: A.facts, banned: A.banned, now: DEMO_NOW, timeZone: TIME_ZONE, key: standardKey }
show(planSchedule({ ...common, mode: 'review', times: cal.meta.times, currentScheduleTimes: '09:00,12:30', dryRun: true }))

say('你', '這三篇我要指定時間，直接排。')
say('AI', '改用直接排程。每篇帶確切時間與冪等鍵：')
show(planSchedule({ ...common, mode: 'direct', dryRun: true }))

say('你', '第一篇現在就發。')
say('AI', '立刻發不能撤回，要你在這一輪明講，並先看過全文。')
show(planPublishNow({ ...common, text: drafts[0].text, confirmedThisTurn: false }))
say('你', '看過了，現在發。')
show(planPublishNow({ ...common, text: drafts[0].text, confirmedThisTurn: true }))

// ---------------------------------------------------------------------------
title('護欄：擋住過量發文')
say('你', '明天幫我排 12 篇，每小時一篇。')
const twelve = Array.from({ length: 12 }, (_, i) => ({ text: `這是明天的第${'一二三四五六七八九十'[i] || (i === 10 ? '十一' : '十二')}篇，各講一件不同的事。`, publish_at: `2026-12-11T${String(8 + i).padStart(2, '0')}:00:00+08:00` }))
show(planSchedule({ ...common, mode: 'direct', drafts: twelve, dryRun: true }))
say('AI', '這個擋不能用確認跳過。要排這麼密，請直接在 MindThread 網站上設定。')

say('你', '那排 5 篇。')
show(planSchedule({ ...common, mode: 'direct', drafts: twelve.filter((_, i) => i % 3 === 0 || i === 11).slice(0, 5), dryRun: true }))
say('你', '確定，就 5 篇。')
show(planSchedule({ ...common, mode: 'direct', drafts: twelve.filter((_, i) => i % 3 === 0 || i === 11).slice(0, 5), confirm: { over_default: true }, dryRun: true }))

say('你', '幫我用朋友的帳號 acc_friend 發一篇。')
show(planSchedule({ ...common, account_id: 'acc_friend', drafts: drafts.slice(0, 1), dryRun: true }))

// ---------------------------------------------------------------------------
title('模式 ⑤ 自動回覆與海巡')
say('你', '幫我開海巡，關鍵字是作品集、轉職設計師，一天最多 10 則，先給我審。')
say('AI', '現在做「自動回覆與海巡」。我用的是登入連線，不能替你打開海巡的開關，先把設定備好：')
show(planPatrol({ hasKey: true, connection: 'oauth', account_id: A.account_id, accounts: [A.account_id], keywords: ['作品集', '轉職設計師'], daily_cap: 10, plan: A.plan, key: standardKey }))

say('你', '關鍵字再加一個選舉，然後不用審了直接送。')
show(planPatrol({ hasKey: true, connection: 'oauth', account_id: A.account_id, accounts: [A.account_id], keywords: ['作品集', '轉職設計師', '選舉'], daily_cap: 10, review_before_reply: false, plan: A.plan, key: standardKey }))

say('你', '好，不加了。順便開自動回覆。')
show(planAutoReply({ hasKey: true, account_id: A.account_id, accounts: [A.account_id], enable: true, key: standardKey }))

// ---------------------------------------------------------------------------
title('模式 ⑥ 週報')
say('你', '這週怎麼樣？')
say('AI', '現在做「週報」。先讀資料，全部唯讀：')
show(planRead('report', { hasKey: true, account_id: A.account_id }))
const report = weeklyReport({ week_end: '2026-12-10', posts, queued: 3, posts_per_day: 1, time_zone: TIME_ZONE, patrol: { replies: 0 }, events: [] })
out('')
out(renderWeeklyReport(report, A.handle).trimEnd())

// ---------------------------------------------------------------------------
title('沒有 MindThread 連線時')
say('你', '（換一台沒接 MindThread 的電腦）把這三篇排進去。')
show(planSchedule({ hasKey: false, drafts, timeZone: TIME_ZONE }))
say('你', '那幫我開海巡。')
show(planPatrol({ hasKey: false, keywords: ['作品集'] }))

// ---------------------------------------------------------------------------
title('結束')
out(`這次乾跑一共印出 ${callCount} 個工具呼叫，${checked} 個都對照過 MindThread 線上工具定義的快照，參數名稱與型別全部相符。`)
out('實際送出的請求：0。')
