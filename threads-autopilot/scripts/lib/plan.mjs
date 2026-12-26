// Plan builder. Turns "what you want" into the exact MindThread MCP calls, in
// order, with arguments. It never calls the network: the AI shows you this plan,
// and runs the calls only after you say yes. With no key it returns a manual
// posting checklist instead.

import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { LIMITS, checkSchedule, checkPatrol, checkPublishNow } from './guard.mjs'
import { lintPost } from './lint.mjs'
import { localParts } from './text.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
export const SIGNUP_URL = 'https://mindthread.tw'
export const MCP_URL = 'https://mindthread.tw/api/mcp'

let cachedSchema = null
export function loadSchema() {
  if (!cachedSchema) cachedSchema = JSON.parse(readFileSync(join(HERE, '..', 'tools-schema.json'), 'utf8'))
  return cachedSchema
}

const typeOf = (v) => (Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v)

// Checks one planned call against the tool snapshot taken from the live server.
export function validateCall(call, schema = loadSchema()) {
  const problems = []
  const tool = schema.tools[call.tool]
  if (!tool) return [`unknown tool: ${call.tool}`]
  const args = call.arguments || {}
  for (const r of tool.required) if (args[r] === undefined || args[r] === null || args[r] === '') problems.push(`${call.tool}: missing required "${r}"`)
  for (const [k, v] of Object.entries(args)) {
    const p = tool.properties[k]
    if (!p) { problems.push(`${call.tool}: unknown parameter "${k}"`); continue }
    const t = typeOf(v)
    const want = Array.isArray(p.type) ? p.type : [p.type]
    const okType = want.includes(t) || (want.includes('number') && t === 'integer')
    if (p.type && !okType) problems.push(`${call.tool}: "${k}" should be ${want.join('|')}, got ${t}`)
    if (p.enum && !p.enum.includes(v)) problems.push(`${call.tool}: "${k}" must be one of ${p.enum.join(', ')}`)
    if (p.maximum !== undefined && typeof v === 'number' && v > p.maximum) problems.push(`${call.tool}: "${k}" above ${p.maximum}`)
    if (p.minimum !== undefined && typeof v === 'number' && v < p.minimum) problems.push(`${call.tool}: "${k}" below ${p.minimum}`)
    if (p.items && Array.isArray(v) && v.some((x) => typeof x !== p.items && !(p.items === 'object' && x && typeof x === 'object'))) problems.push(`${call.tool}: items of "${k}" should be ${p.items}`)
  }
  return problems
}

function call(tool, args, note, extra = {}) {
  const schema = loadSchema()
  return { tool, arguments: args, scope: schema.tools[tool]?.scope ?? null, read_only: schema.tools[tool]?.read_only ?? false, note, ...extra }
}

// key.scopes is data.key.scopes from get_me: { "content:schedule": "allow" | "ask" | "deny", ... }
function annotateScopes(calls, key) {
  const scopes = key?.scopes
  if (!scopes) return calls
  return calls.map((c) => {
    const s = c.effective_scope || c.scope
    if (!s) return c
    const mode = scopes[s]
    if (mode === 'deny') return { ...c, will: 'fail', will_note: `這把金鑰的 ${s} 權限是「拒絕」。會回 insufficient_scope：停下來，請你到 設定 → API 金鑰 改權限，不要重試。` }
    if (mode === 'ask') return { ...c, will: 'ask', will_note: `這把金鑰的 ${s} 權限是「先問我」。會回 approval_required：把確認連結原樣交給你，你在 mindthread.tw 按確認後伺服器自己執行，AI 每 15 秒查一次 get_approval，不重送。` }
    return c
  })
}

export function idempotencyKey(accountId, publishAt, text) {
  const h = createHash('sha256').update(`${accountId}|${publishAt}|${text}`).digest('hex').slice(0, 12)
  return `threads-autopilot-${h}`
}

function chunk(list, size) {
  const out = []
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size))
  return out
}

function manualChecklist(drafts, timeZone) {
  return drafts.map((d, i) => {
    const lp = d.publish_at && !Number.isNaN(Date.parse(d.publish_at)) ? localParts(timeZone, new Date(d.publish_at)) : null
    return {
      n: i + 1,
      date: lp ? lp.date : (d.date || null),
      time: lp ? `${String(lp.hour).padStart(2, '0')}:${String(lp.minute).padStart(2, '0')}` : (d.time || null),
      text: d.text,
    }
  })
}

// opts:
//   mode: 'review' (default: drafts go to the review queue) | 'direct' (exact-time scheduling)
//   hasKey: false -> manual checklist, no calls
//   account_id, accounts (ids from list_accounts), key ({ kind, scopes } from get_me)
//   drafts: [{ text, publish_at, media_urls? }]
//   times: ['12:30','21:00'] calendar times, currentScheduleTimes: '09:00,21:00' from get_account_settings
//   existing: already scheduled posts, facts / banned for the linter, confirm, now, timeZone, dryRun
export function planSchedule(opts) {
  const timeZone = opts.timeZone || 'Asia/Taipei'
  const mode = opts.mode || 'review'
  const drafts = opts.drafts || []
  const dryRun = Boolean(opts.dryRun)
  const base = { mode, dry_run: dryRun, time_zone: timeZone, calls: [], manual: null, blocked: [], needs_confirm: [], lint: [], human_steps: [], notes: [] }

  // 1. every draft has to pass the linter first
  for (const [i, d] of drafts.entries()) {
    const r = lintPost(d.text, { facts: opts.facts, banned: opts.banned, allowNumbers: opts.allowNumbers })
    if (!r.ok) base.blocked.push({ code: 'lint_failed', message: `第 ${i + 1} 篇沒過檢查：${r.errors.map((e) => e.message).join(' ')}`, index: i })
    if (r.warnings.length) base.lint.push({ index: i, warnings: r.warnings.map((w) => w.code) })
  }

  // 2. no key: degrade to a manual checklist
  if (!opts.hasKey) {
    base.mode = 'manual'
    base.manual = manualChecklist(drafts, timeZone)
    base.human_steps = [
      '照上面的清單，在每篇的日期與時間自己貼到 Threads。',
      `想讓它自動排、時間到自己發、電腦不用開：到 ${SIGNUP_URL} 註冊（14 天試用，不用信用卡），連結 Threads 帳號後，在 AI 裡加上 MindThread（網址 ${MCP_URL}），再說一次「排程」。`,
    ]
    base.notes.push('沒有偵測到 MindThread 連線，所以不呼叫任何工具。學語氣、日曆、寫文都不受影響。')
    return base
  }

  if (!opts.account_id) base.blocked.push({ code: 'no_account', message: '還沒選帳號。先用 list_accounts 列出帳號再選一個。' })

  // 3. guardrails
  const items = drafts.map((d) => ({ account_id: opts.account_id, publish_at: d.publish_at, text: d.text }))
  const guard = checkSchedule(items, {
    accounts: opts.accounts, existing: opts.existing, confirm: opts.confirm, now: opts.now, timeZone,
    // the review queue publishes at the account's own time slots, so lead time is only enforced for exact-time scheduling
    requireLead: mode === 'direct',
  })
  base.blocked.push(...guard.blocked)
  base.needs_confirm.push(...guard.needs_confirm)

  if (base.blocked.length) {
    base.notes.push('有被擋下的項目，所以不產生任何呼叫。先處理上面的問題。')
    return base
  }
  // Nothing is planned until the human has answered every open question.
  if (base.needs_confirm.length) {
    base.notes.push('有要你確認的項目，所以先不產生任何呼叫。你同意之後，在請求的 confirm 加上對應欄位再跑一次。')
    return base
  }

  const calls = []
  calls.push(call('get_me', {}, '確認方案、金鑰種類與每項權限（允許、先問我、拒絕）。'))
  calls.push(call('list_accounts', {}, '確認要操作的帳號在你連結的清單裡。'))

  if (mode === 'review') {
    const wanted = (opts.times || []).join(',')
    if (wanted && opts.currentScheduleTimes !== undefined && wanted !== String(opts.currentScheduleTimes || '').replace(/\s/g, '')) {
      calls.push(call('update_account_settings', {
        account_id: opts.account_id,
        schedule_times: wanted,
        reason: 'Threads Autopilot：把發文時段改成日曆選的時段',
      }, `把帳號的發文時段從「${opts.currentScheduleTimes || '未設定'}」改成「${wanted}」。佇列裡的貼文會照這些時段輪流發。`))
    }
    const batches = chunk(drafts, LIMITS.add_library_batch)
    batches.forEach((batch, bi) => {
      calls.push(call('add_library', {
        account_id: opts.account_id,
        status: 'draft',
        items: batch.map((d) => (d.media_urls?.length ? { text: d.text, media_urls: d.media_urls } : { text: d.text })),
      }, `第 ${bi + 1} 批共 ${batch.length} 篇，放進文案庫的草稿（審核佇列）。這一步不會發出任何東西。`, { effective_scope: 'content:write', step: `add_${bi + 1}` }))
    })
    base.human_steps.push('到 mindthread.tw 的文案庫（手機也可以）逐篇看過，按「排入隊伍」。或回我「全部核准」，我再執行下一步。')
    base.notes.push('審核佇列照帳號的發文時段依序發，一個時段一篇，從你核准之後算起。每篇要指定確切日期，就改用直接排程。')
    const approve = chunk(drafts.map((_, i) => `<add_library 回傳的 ids[${i}]>`), LIMITS.bulk_queue_batch)
    approve.forEach((ids, bi) => {
      calls.push(call('bulk_queue_library', { ids }, `你說「全部核准」之後才執行：把第 ${bi + 1} 批草稿排進發文佇列，照帳號時段自動發。`, { after_human: true, depends_on: 'add_library' }))
    })
    calls.push(call('list_library', { account_id: opts.account_id, status: 'queued' }, '讀回佇列，確認每篇的位置與下一次發文時間（next_publish_at）。', { after_human: true }))
  } else if (mode === 'direct') {
    drafts.forEach((d, i) => {
      const args = { account_id: opts.account_id, text: d.text, publish_at: d.publish_at, idempotency_key: idempotencyKey(opts.account_id, d.publish_at, d.text) }
      if (d.media_urls?.length) args.media_urls = d.media_urls
      calls.push(call('publish', args, `第 ${i + 1} 篇排在 ${d.publish_at}。帶冪等鍵，重送不會變兩篇。`))
    })
    calls.push(call('list_schedules', { account_id: opts.account_id }, '讀回排程，確認每篇的時間與狀態。'))
    base.notes.push('回應裡如果有 warnings（例如排在半夜、文字裡有「昨天」「剛剛」但隔天才發），先給你看再繼續。')
  } else {
    throw new Error('mode must be review or direct')
  }

  // Do not start a batch the daily call quota cannot finish: a half-scheduled week is worse than none.
  // quota is data.api from get_me: { remaining_today, daily_limit }.
  const remaining = opts.quota?.remaining_today
  if (Number.isFinite(remaining) && calls.length > remaining) {
    base.blocked.push({
      code: 'over_daily_quota',
      message: `這個計畫要呼叫 ${calls.length} 次，但這把金鑰今天只剩 ${remaining} 次${opts.quota.daily_limit ? `（每天 ${opts.quota.daily_limit} 次）` : ''}。${mode === 'direct' ? '改用審核佇列（一次最多 20 篇只算一次呼叫），或分兩天排。' : '分兩天排，或等額度在台北時間 0 點重設。'}`,
      needed: calls.length,
      remaining,
    })
    base.notes.push('額度不夠做完整批，所以不產生任何呼叫，避免只排到一半。')
    return base
  }

  base.calls = annotateScopes(calls, opts.key)
  base.estimated_calls = calls.length
  if (opts.key?.kind === 'test') base.notes.push('這是測試金鑰（mt_test_）：歷史貼文成效是示範資料，寫入只模擬，不會發到 Threads。')
  if (dryRun) base.notes.push('乾跑模式：只印出計畫，不呼叫任何工具。')

  const invalid = base.calls.flatMap((c) => validateCall(c))
  if (invalid.length) base.blocked.push({ code: 'schema_mismatch', message: `計畫跟 MindThread 目前的工具定義對不上：${invalid.join('、')}`, problems: invalid })
  return base
}

// Publish one post right now. Only with an explicit yes in the current turn.
export function planPublishNow(opts) {
  const out = { mode: 'publish_now', calls: [], blocked: [], needs_confirm: [], notes: [] }
  if (!opts.hasKey) { out.blocked.push({ code: 'no_key', message: '沒有 MindThread 連線，沒辦法代你發。請自己貼到 Threads。' }); return out }
  const lint = lintPost(opts.text, { facts: opts.facts, banned: opts.banned })
  if (!lint.ok) { out.blocked.push({ code: 'lint_failed', message: lint.errors.map((e) => e.message).join(' ') }); return out }
  if (opts.accounts && !opts.accounts.includes(opts.account_id)) { out.blocked.push({ code: 'unknown_account', message: '這個帳號不在你連結的清單裡。' }); return out }
  const g = checkPublishNow({ confirmed_this_turn: opts.confirmedThisTurn })
  if (!g.ok) { out.needs_confirm.push(...g.needs_confirm); return out }
  out.calls = annotateScopes([
    call('publish', { account_id: opts.account_id, text: opts.text, publish_now: true, idempotency_key: idempotencyKey(opts.account_id, 'now', opts.text) }, '立刻發出。', { effective_scope: 'content:publish_now' }),
  ], opts.key)
  return out
}

// Cloud patrol (replying under other people's posts through the official API).
// opts: { account_id, keywords, daily_cap, review_before_reply, plan, connection: 'oauth' | 'key', discover_only, persona }
export function planPatrol(opts) {
  const out = { mode: 'patrol', calls: [], blocked: [], needs_confirm: [], human_steps: [], notes: [] }
  if (!opts.hasKey) {
    out.blocked.push({ code: 'no_key', message: `海巡要伺服器 24 小時跑，本機做不到。到 ${SIGNUP_URL} 註冊（14 天試用，不用信用卡）接上 MindThread 就能開。` })
    return out
  }
  const g = checkPatrol(opts)
  out.blocked.push(...g.blocked)
  out.needs_confirm.push(...g.needs_confirm)
  if (opts.accounts && !opts.accounts.includes(opts.account_id)) out.blocked.push({ code: 'unknown_account', message: '這個帳號不在你連結的清單裡。' })
  if (out.blocked.length || out.needs_confirm.length) return out

  const oauth = (opts.connection || 'oauth') === 'oauth'
  const args = {
    account_id: opts.account_id,
    keywords: g.effective.keywords,
    daily_cap: g.effective.daily_cap,
    review_before_reply: g.effective.review_before_reply,
    only_main_posts: opts.only_main_posts !== false,
    mode: opts.discover_only ? 'discover' : 'reply',
    // an OAuth connection is never allowed to switch patrol on: the owner flips it on the website
    enabled: oauth ? false : opts.enabled !== false,
  }
  if (opts.persona) args.persona = opts.persona
  const calls = [
    call('get_cloud_patrol', { account_id: opts.account_id }, '先讀現在的海巡設定與今天已回幾則。'),
    call('set_cloud_patrol', args, oauth
      ? '把關鍵字、每日上限、先審再送都設好，開關先保持關閉。'
      : '設定並開啟雲端海巡。每 10 分鐘搜一次，草擬的回覆先進待審。', { effective_scope: args.enabled ? 'patrol:cloud_enable' : 'content:write' }),
  ]
  if (oauth) out.human_steps.push('到 mindthread.tw 的海巡頁把開關打開。用 AI 連線（OAuth）不能代你開海巡，這是刻意的設計。')
  if (!opts.discover_only) {
    calls.push(call('list_pending_replies', { account_id: opts.account_id }, '開啟之後：列出待審的回覆草稿，逐則給你看原貼文與草稿。免費方案每 60 分鐘查一次就好，每查一次算一次額度。', { after_human: oauth }))
    out.notes.push('你說好的才 approve_pending_reply（可以附你改過的文字），不要的 reject_pending_reply，被退回的貼文不會再提。')
    out.notes.push('回覆要補細節、親身經驗或不同觀點。只有稱讚的草稿建議退回。')
  } else {
    out.notes.push('只找貼文模式：不叫 AI、不發任何東西。找到的貼文會出現在 list_pending_replies，type 是 discovered。')
  }
  out.calls = annotateScopes(calls, opts.key)
  const invalid = out.calls.flatMap((c) => validateCall(c))
  if (invalid.length) out.blocked.push({ code: 'schema_mismatch', message: invalid.join('、') })
  return out
}

// Auto-reply to comments on your own posts.
export function planAutoReply(opts) {
  const out = { mode: 'auto_reply', calls: [], blocked: [], needs_confirm: [], human_steps: [], notes: [] }
  if (!opts.hasKey) {
    out.blocked.push({ code: 'no_key', message: `自動回覆要伺服器 24 小時接留言，本機做不到。到 ${SIGNUP_URL} 註冊（14 天試用，不用信用卡）接上 MindThread 就能開。` })
    return out
  }
  if (opts.accounts && !opts.accounts.includes(opts.account_id)) { out.blocked.push({ code: 'unknown_account', message: '這個帳號不在你連結的清單裡。' }); return out }
  const enable = opts.enable !== false
  const args = { account_id: opts.account_id, auto_reply_enabled: enable, reason: `Threads Autopilot：${enable ? '開啟' : '關閉'}自動回覆` }
  if (opts.etag) args.if_match = opts.etag
  out.calls = annotateScopes([
    call('get_account_settings', { account_id: opts.account_id }, '讀現在的設定與護欄版本（etag）。'),
    call('update_account_settings', args, enable
      ? '開啟自動回覆。伺服器把「開啟」算成放寬護欄，可能要你在網站按確認。'
      : '關閉自動回覆。收緊護欄不用另外確認。', { effective_scope: enable ? 'accounts:guardrails' : 'content:write' }),
  ], opts.key)
  if (enable) out.notes.push('客訴、報價、敏感問題不要交給自動回覆，建議你本人接手。')
  const invalid = out.calls.flatMap((c) => validateCall(c))
  if (invalid.length) out.blocked.push({ code: 'schema_mismatch', message: invalid.join('、') })
  return out
}

// Read-only calls for learning a voice and for the weekly report.
export function planRead(kind, opts) {
  if (!opts.hasKey) return { mode: kind, calls: [], notes: ['沒有 MindThread 連線：請你貼上自己的貼文（有數字更好），一樣可以分析。'] }
  const a = opts.account_id
  const calls = kind === 'voice'
    ? [
      call('get_me', {}, '確認連線與權限。'),
      call('list_accounts', {}, '列出帳號讓你選。'),
      call('get_top_posts', { account_id: a, limit: 50, metric: 'views', days: 90 }, '讀近 90 天觀看最高的 50 篇與每篇數字。'),
      call('analytics_insights', { account_id: a, period: '30d' }, '讀近 30 天整體成效與表現較好的時段。'),
      call('get_account_settings', { account_id: a }, '讀現有人設與發文時段。'),
    ]
    : [
      call('analytics_insights', { account_id: a, period: '7d' }, '這週整體成效。'),
      call('get_top_posts', { account_id: a, limit: 50, metric: 'views', days: 35 }, '近五週每篇貼文與數字。最近 7 天是這週，前 28 天是基準。一次呼叫就夠，省額度。'),
      call('cloud_patrol_stats', { account_id: a, days: 7 }, '這週海巡回覆的觀看與按讚。'),
      call('list_events', { types: 'post.failed,token.expiring', limit: 50 }, '這週有沒有發文失敗或授權快到期。'),
      call('list_library', { account_id: a, status: 'queued' }, '佇列還剩幾篇。'),
    ]
  const invalid = calls.flatMap((c) => validateCall(c))
  return { mode: kind, calls, blocked: invalid.length ? [{ code: 'schema_mismatch', message: invalid.join('、') }] : [], notes: [] }
}

// Human-readable rendering used by the CLI, the demo and the examples.
export function renderPlan(plan) {
  const L = []
  const title = { review: '排程計畫（審核佇列）', direct: '排程計畫（直接排程）', manual: '手動發文清單（沒有 MindThread 連線）', publish_now: '立刻發文', patrol: '雲端海巡設定', auto_reply: '自動回覆設定', voice: '學語氣要讀的資料', report: '週報要讀的資料' }[plan.mode] || plan.mode
  L.push(`== ${title} ==`)
  for (const b of plan.blocked || []) L.push(`[擋下] ${b.code}: ${b.message}`)
  for (const c of plan.needs_confirm || []) L.push(`[要你確認] ${c.code}: ${c.message}`)
  for (const n of plan.notes || []) L.push(`[說明] ${n}`)
  ;(plan.calls || []).forEach((c, i) => {
    const flags = [c.scope ? `權限 ${c.effective_scope || c.scope}` : '不需要權限', c.read_only ? '唯讀' : '寫入']
    if (c.after_human) flags.push('等你核准後才執行')
    if (c.will === 'ask') flags.push('會先問你')
    if (c.will === 'fail') flags.push('會被拒絕')
    L.push(`${i + 1}. 呼叫 ${c.tool}（${flags.join('，')}）`)
    L.push(`   參數 ${JSON.stringify(c.arguments)}`)
    if (c.note) L.push(`   用途 ${c.note}`)
    if (c.will_note) L.push(`   注意 ${c.will_note}`)
  })
  if (plan.manual) {
    for (const m of plan.manual) {
      L.push(`--- 第 ${m.n} 篇 ${m.date || ''} ${m.time || ''}`)
      L.push(m.text)
    }
  }
  for (const h of plan.human_steps || []) L.push(`[你要做] ${h}`)
  return L.join('\n') + '\n'
}
