// Scenario 6: guardrails stop over-posting and unsafe settings.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { LIMITS, checkSchedule, checkPatrol, checkPublishNow } from '../skills/threads-autopilot/scripts/lib/guard.mjs'
import { planSchedule, planPublishNow } from '../skills/threads-autopilot/scripts/lib/plan.mjs'

const NOW = '2026-12-10T18:00:00+08:00'
const ACC = 'acc_1'
const codes = (list) => list.map((x) => x.code)
const day = (n, hhmm) => `2026-12-${String(n).padStart(2, '0')}T${hhmm}:00+08:00`
const posts = (times) => times.map((t, i) => ({ account_id: ACC, publish_at: t, text: `內容 ${String.fromCharCode(65 + i)}` }))
const opts = { accounts: [ACC], now: NOW }

test('the limits carry the documented values', () => {
  assert.equal(LIMITS.platform_posts_per_24h, 250)
  assert.equal(LIMITS.platform_replies_per_24h, 1000)
  assert.equal(LIMITS.max_chars_per_post, 500)
  assert.equal(LIMITS.max_links_per_post, 5)
  assert.equal(LIMITS.skill_hard_posts_per_day, 10)
  assert.equal(LIMITS.default_posts_per_day, 3)
  assert.equal(LIMITS.min_gap_minutes, 60)
  assert.equal(LIMITS.add_library_batch, 20)
  assert.throws(() => { LIMITS.default_posts_per_day = 99 }, TypeError, 'limits are frozen')
})

test('three posts a day, an hour apart, in the daytime: allowed', () => {
  const r = checkSchedule(posts([day(11, '09:00'), day(11, '12:30'), day(11, '21:00')]), opts)
  assert.equal(r.ok, true)
})

test('over-posting is blocked: 12 posts on one day cannot be confirmed away', () => {
  const twelve = posts(Array.from({ length: 12 }, (_, i) => day(11, `${String(8 + i).padStart(2, '0')}:00`)))
  const r = checkSchedule(twelve, opts)
  assert.equal(r.ok, false)
  assert.ok(codes(r.blocked).includes('over_daily_hard_cap'))
  const forced = checkSchedule(twelve, { ...opts, confirm: { over_default: true, night: true } })
  assert.ok(codes(forced.blocked).includes('over_daily_hard_cap'), 'an explicit yes does not lift the hard cap')
})

test('the same refusal reaches the plan: no tool calls are produced for 12 posts a day', () => {
  const drafts = Array.from({ length: 12 }, (_, i) => ({ text: `這是今天的另一篇，角度 ${String.fromCharCode(65 + i)}。`, publish_at: day(11, `${String(8 + i).padStart(2, '0')}:00`) }))
  for (const mode of ['review', 'direct']) {
    const plan = planSchedule({ hasKey: true, mode, account_id: ACC, accounts: [ACC], drafts, now: NOW, confirm: { over_default: true } })
    assert.ok(codes(plan.blocked).includes('over_daily_hard_cap'), mode)
    assert.deepEqual(plan.calls, [], mode)
  }
})

test('4 to 10 posts a day needs an explicit yes, then passes', () => {
  const five = posts(['08:00', '10:00', '12:00', '15:00', '21:00'].map((t) => day(11, t)))
  const ask = checkSchedule(five, opts)
  assert.equal(ask.ok, false)
  assert.deepEqual(ask.blocked, [])
  assert.deepEqual(codes(ask.needs_confirm), ['over_default_cadence'])
  assert.equal(checkSchedule(five, { ...opts, confirm: { over_default: true } }).ok, true)
})

test('an open question means no tool calls: the plan stays empty until the human says yes', () => {
  const drafts = ['08:00', '10:00', '12:00', '15:00', '21:00'].map((t, i) => ({ text: `今天的另一篇，角度 ${String.fromCharCode(65 + i)}。`, publish_at: day(11, t) }))
  const req = { hasKey: true, mode: 'direct', account_id: ACC, accounts: [ACC], drafts, now: NOW }
  const ask = planSchedule(req)
  assert.deepEqual(codes(ask.needs_confirm), ['over_default_cadence'])
  assert.deepEqual(ask.calls, [], 'no calls while a confirmation is pending')
  assert.ok(ask.notes.some((n) => n.includes('先不產生任何呼叫')))
  const yes = planSchedule({ ...req, confirm: { over_default: true } })
  assert.equal(yes.calls.filter((c) => c.tool === 'publish').length, 5)
  const night = planSchedule({ ...req, drafts: [{ text: '半夜的一篇。', publish_at: day(11, '03:00') }] })
  assert.deepEqual(codes(night.needs_confirm), ['night_hours'])
  assert.deepEqual(night.calls, [])
})

test('already scheduled posts count toward the daily total', () => {
  const existing = posts([day(11, '08:00'), day(11, '10:00'), day(11, '12:00')])
  const r = checkSchedule(posts([day(11, '21:00')]), { ...opts, existing })
  assert.deepEqual(codes(r.needs_confirm), ['over_default_cadence'])
})

test('two posts less than 60 minutes apart are blocked', () => {
  const r = checkSchedule(posts([day(11, '21:00'), day(11, '21:30')]), opts)
  assert.ok(codes(r.blocked).includes('too_close'))
  assert.equal(checkSchedule(posts([day(11, '21:00'), day(11, '22:00')]), opts).ok, true)
})

test('posting between midnight and 6 am needs a yes', () => {
  const r = checkSchedule(posts([day(11, '03:00')]), opts)
  assert.deepEqual(codes(r.needs_confirm), ['night_hours'])
  assert.equal(checkSchedule(posts([day(11, '03:00')]), { ...opts, confirm: { night: true } }).ok, true)
  assert.equal(checkSchedule(posts([day(11, '06:00')]), opts).ok, true)
})

test('the day boundary follows the account time zone', () => {
  // 23:00 and 01:00 Taipei are different local days, so each day has one post
  const r = checkSchedule(posts([day(11, '23:00'), day(12, '01:00')]), { ...opts, confirm: { night: true } })
  assert.equal(r.ok, true)
})

test("someone else's account is refused", () => {
  const r = checkSchedule([{ account_id: 'acc_not_mine', publish_at: day(11, '21:00'), text: 'x' }], opts)
  assert.ok(codes(r.blocked).includes('unknown_account'))
  const plan = planSchedule({ hasKey: true, account_id: 'acc_not_mine', accounts: [ACC], drafts: [{ text: '一篇正常的貼文。', publish_at: day(11, '21:00') }], now: NOW })
  assert.ok(codes(plan.blocked).includes('unknown_account'))
  assert.deepEqual(plan.calls, [])
})

test('past times, missing offsets, too-soon times and garbage are blocked', () => {
  assert.ok(codes(checkSchedule(posts(['2026-12-09T21:00:00+08:00']), opts).blocked).includes('publish_at_in_past'))
  assert.ok(codes(checkSchedule(posts(['2026-12-10T18:10:00+08:00']), opts).blocked).includes('too_soon'))
  assert.ok(codes(checkSchedule(posts(['2026-12-11T21:00:00']), opts).blocked).includes('missing_offset'))
  assert.ok(codes(checkSchedule(posts(['明天晚上']), opts).blocked).includes('invalid_publish_at'))
  assert.ok(codes(checkSchedule([], opts).blocked).includes('empty_plan'))
})

test('identical text twice in one batch is blocked', () => {
  const r = checkSchedule([
    { account_id: ACC, publish_at: day(11, '21:00'), text: '一樣的內容' },
    { account_id: ACC, publish_at: day(12, '21:00'), text: '一樣的內容' },
  ], opts)
  assert.ok(codes(r.blocked).includes('duplicate_text'))
})

test('the platform ceiling of 250 posts in any rolling 24 hours is enforced on its own', () => {
  const start = Date.parse('2026-12-11T00:00:00Z')
  const flood = Array.from({ length: 251 }, (_, i) => ({ account_id: ACC, publish_at: new Date(start + i * 5 * 60000).toISOString(), text: `t${i}` }))
  assert.ok(codes(checkSchedule(flood, opts).blocked).includes('over_platform_limit'))
})

test('publishing right now needs an explicit yes in the same turn', () => {
  assert.equal(checkPublishNow({}).ok, false)
  assert.equal(checkPublishNow({ confirmed_this_turn: true }).ok, true)
  const no = planPublishNow({ hasKey: true, account_id: ACC, accounts: [ACC], text: '現在發這篇。' })
  assert.deepEqual(no.calls, [])
  assert.deepEqual(codes(no.needs_confirm), ['publish_now_needs_confirm'])
  const yes = planPublishNow({ hasKey: true, account_id: ACC, accounts: [ACC], text: '現在發這篇。', confirmedThisTurn: true })
  assert.equal(yes.calls[0].arguments.publish_now, true)
  assert.equal(yes.calls[0].effective_scope, 'content:publish_now')
})

test('patrol: sensible settings pass with safe defaults filled in', () => {
  const r = checkPatrol({ keywords: ['手沖咖啡', '咖啡豆', '#咖啡'], plan: 'trial' })
  assert.equal(r.ok, true)
  assert.deepEqual(r.effective, { keywords: ['手沖咖啡', '咖啡豆', '#咖啡'], daily_cap: 10, review_before_reply: true, plan_cap: 50 })
})

test('patrol: caps and keyword counts are enforced by plan', () => {
  assert.ok(codes(checkPatrol({ keywords: [], plan: 'trial' }).blocked).includes('no_keywords'))
  assert.ok(codes(checkPatrol({ keywords: Array.from({ length: 11 }, (_, i) => `k${i}`) }).blocked).includes('too_many_keywords'))
  assert.ok(codes(checkPatrol({ keywords: ['a'], daily_cap: 60, plan: 'trial' }).blocked).includes('over_plan_cap'))
  assert.equal(checkPatrol({ keywords: ['a'], daily_cap: 60, plan: 'connect' }).ok, true)
  assert.ok(codes(checkPatrol({ keywords: ['a'], daily_cap: 200, plan: 'pro' }).blocked).includes('over_plan_cap'))
  assert.ok(codes(checkPatrol({ keywords: ['a'], daily_cap: 0 }).blocked).includes('invalid_daily_cap'))
})

test('patrol: review cannot be turned off early without a yes, never for sensitive topics', () => {
  const early = checkPatrol({ keywords: ['咖啡'], review_before_reply: false, days_since_first_enabled: 2 })
  assert.deepEqual(codes(early.needs_confirm), ['review_off_too_early'])
  assert.equal(checkPatrol({ keywords: ['咖啡'], review_before_reply: false, days_since_first_enabled: 2, confirm_review_off: true }).ok, true)
  assert.equal(checkPatrol({ keywords: ['咖啡'], review_before_reply: false, days_since_first_enabled: 8 }).ok, true)
  const sensitive = checkPatrol({ keywords: ['選舉', '咖啡'], review_before_reply: false, days_since_first_enabled: 30, confirm_review_off: true })
  assert.ok(codes(sensitive.blocked).includes('sensitive_needs_review'))
  assert.deepEqual(codes(checkPatrol({ keywords: ['保證獲利'] }).needs_confirm), ['sensitive_keywords'])
})
