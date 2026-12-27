// Auto-reply, cloud patrol and the weekly report.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { planPatrol, planAutoReply, validateCall, renderPlan } from '../skills/threads-autopilot/scripts/lib/plan.mjs'
import { weeklyReport, renderWeeklyReport } from '../skills/threads-autopilot/scripts/lib/report.mjs'

const ACC = 'acc_1'
const base = { hasKey: true, account_id: ACC, accounts: [ACC], keywords: ['手沖咖啡', '咖啡豆', '#咖啡'], plan: 'trial' }
const posts = JSON.parse(readFileSync(new URL('../examples/personal-brand/posts.json', import.meta.url), 'utf8'))

test('one sentence becomes a safe patrol setting: review on, main posts only, cap 10', () => {
  const plan = planPatrol({ ...base, connection: 'key' })
  assert.deepEqual(plan.blocked, [])
  const set = plan.calls.find((c) => c.tool === 'set_cloud_patrol')
  assert.deepEqual(set.arguments, {
    account_id: ACC, keywords: ['手沖咖啡', '咖啡豆', '#咖啡'], daily_cap: 10,
    review_before_reply: true, only_main_posts: true, mode: 'reply', enabled: true,
  })
  assert.equal(set.effective_scope, 'patrol:cloud_enable')
  assert.deepEqual(plan.calls.map((c) => c.tool), ['get_cloud_patrol', 'set_cloud_patrol', 'list_pending_replies'])
  for (const c of plan.calls) assert.deepEqual(validateCall(c), [])
})

test('an OAuth connection never switches patrol on: settings are staged and the owner flips the switch', () => {
  const plan = planPatrol({ ...base, connection: 'oauth' })
  const set = plan.calls.find((c) => c.tool === 'set_cloud_patrol')
  assert.equal(set.arguments.enabled, false)
  assert.equal(set.effective_scope, 'content:write')
  assert.ok(plan.human_steps.some((s) => s.includes('把開關打開')))
  assert.equal(planPatrol(base).calls.find((c) => c.tool === 'set_cloud_patrol').arguments.enabled, false, 'oauth is the default assumption')
})

test('find-only mode posts nothing', () => {
  const plan = planPatrol({ ...base, connection: 'key', discover_only: true })
  assert.equal(plan.calls.find((c) => c.tool === 'set_cloud_patrol').arguments.mode, 'discover')
  assert.ok(!plan.calls.some((c) => c.tool === 'list_pending_replies' && !c.note))
  assert.ok(plan.notes.some((n) => n.includes('不發任何東西')))
})

test('unsafe patrol requests produce no calls', () => {
  const tooMany = planPatrol({ ...base, keywords: Array.from({ length: 12 }, (_, i) => `k${i}`) })
  assert.deepEqual(tooMany.calls, [])
  assert.equal(tooMany.blocked[0].code, 'too_many_keywords')
  const political = planPatrol({ ...base, keywords: ['選舉'], review_before_reply: false })
  assert.deepEqual(political.calls, [])
  assert.equal(political.blocked[0].code, 'sensitive_needs_review')
  const foreign = planPatrol({ ...base, account_id: 'someone_else' })
  assert.ok(foreign.blocked.some((b) => b.code === 'unknown_account'))
})

test('ask permission on patrol:cloud_enable is surfaced before the call', () => {
  const plan = planPatrol({ ...base, connection: 'key', key: { kind: 'live', scopes: { 'patrol:cloud_enable': 'ask' } } })
  const set = plan.calls.find((c) => c.tool === 'set_cloud_patrol')
  assert.equal(set.will, 'ask')
  assert.match(renderPlan(plan), /會先問你/)
})

test('turning auto-reply on is a guardrail loosening, turning it off is not', () => {
  const on = planAutoReply({ hasKey: true, account_id: ACC, accounts: [ACC], enable: true, etag: 'g1.abc' })
  const upd = on.calls.find((c) => c.tool === 'update_account_settings')
  assert.equal(upd.arguments.auto_reply_enabled, true)
  assert.equal(upd.arguments.if_match, 'g1.abc')
  assert.equal(upd.effective_scope, 'accounts:guardrails')
  assert.deepEqual(validateCall(upd), [])
  const off = planAutoReply({ hasKey: true, account_id: ACC, accounts: [ACC], enable: false })
  assert.equal(off.calls[1].arguments.auto_reply_enabled, false)
  assert.equal(off.calls[1].effective_scope, 'content:write')
})

test('weekly report: this week against the four weeks before, by median', () => {
  const r = weeklyReport({ week_end: '2026-12-10', posts, queued: 6, posts_per_day: 1 })
  assert.equal(r.numbers.posts_this_week, 6)
  assert.equal(r.numbers.posts_baseline, 8)
  assert.equal(r.numbers.median_views_this_week, 3000)
  assert.equal(r.numbers.median_views_baseline, 2250)
  assert.equal(r.numbers.change, 0.33)
  assert.equal(r.numbers.queue_days_left, 6)
  assert.equal(r.best[0].views, 4600)
  assert.equal(r.best.length, 3)
  assert.ok(r.findings[0].includes('比前四週高'))
  assert.ok(r.suggestions.length >= 1 && r.suggestions.length <= 3)
})

test('weekly report refuses to conclude from a thin sample', () => {
  const few = { ok: true, data: { posts: posts.data.posts.slice(0, 3) } }
  const r = weeklyReport({ week_end: '2026-12-10', posts: few })
  assert.equal(r.numbers.enough_sample, false)
  assert.ok(r.findings[0].includes('樣本太少'))
  assert.ok(!r.findings.some((f) => f.includes('比前四週高')))
})

test('weekly report surfaces failures, expiring authorization, a short queue and patrol results', () => {
  const r = weeklyReport({
    week_end: '2026-12-10', posts, queued: 2, posts_per_day: 1,
    events: [{ type: 'post.failed' }, { type: 'post.failed' }, { type: 'token.expiring' }],
    patrol: { replies: 12, views: 3400, likes: 20 },
  })
  assert.equal(r.numbers.failures, 2)
  const all = [...r.findings, ...r.suggestions].join('\n')
  assert.match(all, /2 篇發文失敗/)
  assert.match(all, /海巡這週送出 12 則回覆/)
  assert.match(all, /不等於你自己貼文的觀看會變高/)
  assert.ok(r.suggestions.length <= 3)
})

test('the rendered report promises nothing and has no broken values', () => {
  const md = renderWeeklyReport(weeklyReport({ week_end: '2026-12-10', posts, queued: 6, posts_per_day: 1 }), '@yuan.uxnotes')
  assert.match(md, /# 週報：@yuan\.uxnotes/)
  assert.match(md, /沒有人能保證觸及/)
  assert.doesNotMatch(md, /undefined|NaN|一定會|保證漲/)
})
