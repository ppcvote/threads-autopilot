// Scenario 4: the scheduling request has the right tools and arguments.
// Every planned call is validated against the snapshot of MindThread's live tool list.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { planSchedule, planPublishNow, planRead, validateCall, loadSchema, idempotencyKey, renderPlan } from '../skills/threads-autopilot/scripts/lib/plan.mjs'

const NOW = '2026-12-10T18:00:00+08:00'
const ACC = 'acc_1'
const drafts = [
  { text: '第一篇的內容，講一件真的發生的事。', publish_at: '2026-12-11T21:00:00+08:00' },
  { text: '第二篇的內容，換一個角度。', publish_at: '2026-12-12T22:00:00+08:00' },
  { text: '第三篇的內容，收在一個動作。', publish_at: '2026-12-13T21:00:00+08:00' },
]
const base = { hasKey: true, account_id: ACC, accounts: [ACC], drafts, now: NOW }
const tools = (plan) => plan.calls.map((c) => c.tool)

test('the snapshot holds the tools this skill depends on', () => {
  const s = loadSchema()
  assert.ok(s.tool_count >= 43)
  for (const t of ['get_me', 'list_accounts', 'get_top_posts', 'analytics_insights', 'get_account_settings', 'update_account_settings', 'add_library', 'bulk_queue_library', 'approve_library_item', 'list_library', 'publish', 'schedule_text', 'list_schedules', 'cancel_schedule', 'set_cloud_patrol', 'get_cloud_patrol', 'list_pending_replies', 'approve_pending_reply', 'reject_pending_reply', 'cloud_patrol_stats', 'list_events', 'save_brand_doc', 'get_brand_doc', 'get_approval', 'disable_this_key']) {
    assert.ok(s.tools[t], `missing ${t}`)
  }
  assert.deepEqual(s.tools.publish.required, ['account_id'])
  assert.deepEqual(s.tools.add_library.required, ['account_id', 'items'])
})

test('default mode is the review queue: drafts first, queue only after the human approves', () => {
  const plan = planSchedule(base)
  assert.equal(plan.mode, 'review')
  assert.deepEqual(plan.blocked, [])
  assert.deepEqual(tools(plan), ['get_me', 'list_accounts', 'add_library', 'bulk_queue_library', 'list_library'])
  const add = plan.calls.find((c) => c.tool === 'add_library')
  assert.equal(add.arguments.status, 'draft')
  assert.equal(add.arguments.account_id, ACC)
  assert.deepEqual(add.arguments.items, drafts.map((d) => ({ text: d.text })))
  assert.equal(add.effective_scope, 'content:write')
  const queue = plan.calls.find((c) => c.tool === 'bulk_queue_library')
  assert.equal(queue.after_human, true)
  assert.equal(queue.arguments.ids.length, 3)
  assert.ok(plan.human_steps.some((s) => s.includes('排入隊伍')))
  assert.ok(!tools(plan).includes('publish'), 'review mode never calls publish')
})

test('every call in every mode matches the live tool schema', () => {
  const plans = [
    planSchedule(base),
    planSchedule({ ...base, mode: 'direct' }),
    planSchedule({ ...base, times: ['21:00', '22:00'], currentScheduleTimes: '09:00' }),
    planRead('voice', { hasKey: true, account_id: ACC }),
    planRead('report', { hasKey: true, account_id: ACC }),
    planPublishNow({ hasKey: true, account_id: ACC, accounts: [ACC], text: '現在發這篇。', confirmedThisTurn: true }),
  ]
  let n = 0
  for (const p of plans) for (const c of p.calls) { assert.deepEqual(validateCall(c), [], `${c.tool}`); n++ }
  assert.ok(n >= 20)
})

test('validateCall catches wrong tools, missing fields, unknown fields and wrong types', () => {
  assert.deepEqual(validateCall({ tool: 'post_to_threads', arguments: {} }), ['unknown tool: post_to_threads'])
  assert.ok(validateCall({ tool: 'publish', arguments: { text: 'x' } }).some((m) => m.includes('missing required "account_id"')))
  assert.ok(validateCall({ tool: 'publish', arguments: { account_id: 'a', scheduled_time: 'x' } }).some((m) => m.includes('unknown parameter "scheduled_time"')))
  assert.ok(validateCall({ tool: 'publish', arguments: { account_id: 'a', publish_now: 'yes' } }).some((m) => m.includes('should be boolean')))
  assert.ok(validateCall({ tool: 'set_cloud_patrol', arguments: { account_id: 'a', mode: 'spam' } }).some((m) => m.includes('must be one of')))
  assert.ok(validateCall({ tool: 'add_library', arguments: { account_id: 'a', items: ['text'] } }).some((m) => m.includes('items of "items"')))
})

test('direct mode: one publish per post with publish_at and a stable idempotency key', () => {
  const plan = planSchedule({ ...base, mode: 'direct' })
  const pubs = plan.calls.filter((c) => c.tool === 'publish')
  assert.equal(pubs.length, 3)
  for (const [i, c] of pubs.entries()) {
    assert.equal(c.arguments.publish_at, drafts[i].publish_at)
    assert.match(c.arguments.publish_at, /[+-]\d{2}:\d{2}$/)
    assert.equal(c.arguments.text, drafts[i].text)
    assert.equal(c.arguments.publish_now, undefined, 'never publish_now when scheduling')
    assert.equal(c.arguments.idempotency_key, idempotencyKey(ACC, drafts[i].publish_at, drafts[i].text))
    assert.equal(c.scope, 'content:schedule')
  }
  assert.equal(new Set(pubs.map((c) => c.arguments.idempotency_key)).size, 3)
  assert.equal(plan.calls.at(-1).tool, 'list_schedules')
  const again = planSchedule({ ...base, mode: 'direct' })
  assert.deepEqual(again.calls.map((c) => c.arguments.idempotency_key), plan.calls.map((c) => c.arguments.idempotency_key), 'same request gives the same keys')
})

test('calendar times are written to the account only when they differ', () => {
  const changed = planSchedule({ ...base, times: ['21:00', '22:00'], currentScheduleTimes: '09:00,12:30' })
  const upd = changed.calls.find((c) => c.tool === 'update_account_settings')
  assert.equal(upd.arguments.schedule_times, '21:00,22:00')
  assert.ok(upd.arguments.reason)
  const same = planSchedule({ ...base, times: ['21:00', '22:00'], currentScheduleTimes: '21:00, 22:00' })
  assert.ok(!tools(same).includes('update_account_settings'))
})

test('more than 20 posts are split into add_library batches of 20', () => {
  const many = Array.from({ length: 45 }, (_, i) => ({ text: `第 ${i + 1} 篇，內容各不相同。`, publish_at: new Date(Date.parse('2026-12-11T13:00:00Z') + i * 86400000).toISOString() }))
  const plan = planSchedule({ ...base, drafts: many, allowNumbers: many.map((_, i) => `${i + 1}篇`) })
  assert.deepEqual(plan.blocked, [])
  const adds = plan.calls.filter((c) => c.tool === 'add_library')
  assert.deepEqual(adds.map((c) => c.arguments.items.length), [20, 20, 5])
  assert.equal(plan.calls.filter((c) => c.tool === 'bulk_queue_library').length, 1)
})

test('key permissions are read from get_me: ask means hand over the link, deny means stop', () => {
  const ask = planSchedule({ ...base, mode: 'direct', key: { kind: 'live', scopes: { read: 'allow', 'content:schedule': 'ask' } } })
  const p = ask.calls.find((c) => c.tool === 'publish')
  assert.equal(p.will, 'ask')
  assert.match(p.will_note, /approval_required/)
  assert.match(p.will_note, /get_approval/)
  const deny = planSchedule({ ...base, mode: 'direct', key: { kind: 'live', scopes: { 'content:schedule': 'deny' } } })
  assert.equal(deny.calls.find((c) => c.tool === 'publish').will, 'fail')
  assert.match(deny.calls.find((c) => c.tool === 'publish').will_note, /不要重試/)
  const test_ = planSchedule({ ...base, key: { kind: 'test', scopes: {} } })
  assert.ok(test_.notes.some((n) => n.includes('mt_test_')))
})

test('a batch the daily quota cannot finish is refused whole, with a way out', () => {
  const many = Array.from({ length: 30 }, (_, i) => ({ text: `不同的一篇，角度 ${String.fromCharCode(0x4e00 + i)}。`, publish_at: new Date(Date.parse('2026-12-11T13:00:00Z') + i * 86400000).toISOString() }))
  const direct = planSchedule({ ...base, mode: 'direct', drafts: many, quota: { remaining_today: 20, daily_limit: 50 } })
  assert.deepEqual(direct.calls, [])
  const b = direct.blocked.find((x) => x.code === 'over_daily_quota')
  assert.equal(b.needed, 33)
  assert.equal(b.remaining, 20)
  assert.match(b.message, /改用審核佇列/)
  // the review queue needs 2 batches instead of 30 publish calls, so the same quota is enough
  const review = planSchedule({ ...base, drafts: many, quota: { remaining_today: 20, daily_limit: 50 } })
  assert.deepEqual(review.blocked, [])
  assert.equal(review.estimated_calls, review.calls.length)
  assert.ok(review.calls.length <= 8)
  const plenty = planSchedule({ ...base, mode: 'direct', drafts: many, quota: { remaining_today: 480, daily_limit: 500 } })
  assert.equal(plenty.calls.filter((c) => c.tool === 'publish').length, 30)
})

test('images are passed as media_urls and survive validation', () => {
  const plan = planSchedule({ ...base, mode: 'direct', drafts: [{ ...drafts[0], media_urls: ['https://example.com/a.jpg'] }] })
  const p = plan.calls.find((c) => c.tool === 'publish')
  assert.deepEqual(p.arguments.media_urls, ['https://example.com/a.jpg'])
  assert.deepEqual(validateCall(p), [])
})

test('a draft that fails the linter blocks the whole plan and produces no calls', () => {
  const plan = planSchedule({ ...base, drafts: [...drafts, { text: '我們幫 300 位客戶成長。', publish_at: '2026-12-14T21:00:00+08:00' }], facts: ['做設計 8 年'] })
  assert.ok(plan.blocked.some((b) => b.code === 'lint_failed'))
  assert.deepEqual(plan.calls, [])
})

test('dry run is labelled and the rendering shows tool, arguments and permission', () => {
  const plan = planSchedule({ ...base, dryRun: true })
  assert.equal(plan.dry_run, true)
  const out = renderPlan(plan)
  assert.match(out, /乾跑模式：只印出計畫，不呼叫任何工具/)
  assert.match(out, /呼叫 add_library（權限 content:write，寫入）/)
  assert.match(out, /"status":"draft"/)
  assert.match(out, /等你核准後才執行/)
})

test('reading for voice and report uses read-only tools only', () => {
  for (const kind of ['voice', 'report']) {
    const plan = planRead(kind, { hasKey: true, account_id: ACC })
    assert.ok(plan.calls.length >= 5)
    assert.ok(plan.calls.every((c) => c.read_only === true), kind)
  }
  const top = planRead('voice', { hasKey: true, account_id: ACC }).calls.find((c) => c.tool === 'get_top_posts')
  assert.deepEqual(top.arguments, { account_id: ACC, limit: 50, metric: 'views', days: 90 })
})
