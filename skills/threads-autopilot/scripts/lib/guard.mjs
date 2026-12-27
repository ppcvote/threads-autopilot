// Guardrails. Every number here has a source, listed in references/guardrails.md.
// "official" = Meta documentation. "data" = MindThread platform data.
// "ours" = a conservative default this skill chose.

import { localParts } from './text.mjs'

export const LIMITS = Object.freeze({
  // official: Threads API rate limiting, per profile, rolling 24 hours
  platform_posts_per_24h: 250,
  platform_replies_per_24h: 1000,
  // official: a single Threads post holds 500 characters
  max_chars_per_post: 500,
  // official: more than 5 links makes the API publish fail (since 2025-12-22)
  max_links_per_post: 5,
  // data: 1 to 10 posts a day showed no drop in views per post. Above 10 the data is unreliable.
  skill_hard_posts_per_day: 10,
  // ours: the default cadence. More than this needs an explicit yes.
  default_posts_per_day: 3,
  // ours: minimum gap between two posts of the same account
  min_gap_minutes: 60,
  // ours, aligned with the server's off_hours warning: 00:00 to 05:59 local needs an explicit yes
  night_start_hour: 0,
  night_end_hour: 6,
  // server: a publish_at less than 30 minutes away counts as "publish now"
  min_lead_minutes: 30,
  // server: add_library takes up to 20 items, bulk_queue_library up to 50 ids
  add_library_batch: 20,
  bulk_queue_batch: 50,
  // server: cloud patrol takes 1 to 10 keywords. 3 to 5 works best.
  patrol_keywords_max: 10,
  // ours: default daily reply cap for cloud patrol
  patrol_default_daily_cap: 10,
  // server: daily_cap ceiling by plan (add-ons can raise paid plans to 100; live tool definition 2026-12-23)
  patrol_cap_by_plan: Object.freeze({ free: 50, trial: 50, connect: 80, pro: 80, business: 80 }),
  // ours: keep review-before-reply on for the first 7 days
  review_first_days: 7,
})

const SENSITIVE_KEYWORDS = /(政治|選舉|投票|罷免|總統|立委|藍營|綠營|白營|統獨|療效|治療|治好|痊癒|抗癌|減肥藥|保證獲利|穩賺|報酬率|飆股|明牌|內線|election|politic|cure|guaranteed return)/i

function issue(code, message, extra = {}) {
  return { code, message, ...extra }
}

// items: [{ account_id, publish_at, text }]
// opts.accounts: account ids returned by list_accounts (the only accounts the skill may touch)
// opts.existing: posts already scheduled [{ account_id, publish_at }]
// opts.confirm: { over_default: bool, night: bool } explicit yes from the user this turn
export function checkSchedule(items, opts = {}) {
  const now = opts.now ? new Date(opts.now) : new Date()
  const timeZone = opts.timeZone || 'Asia/Taipei'
  const confirm = opts.confirm || {}
  const accounts = opts.accounts || null
  const existing = opts.existing || []
  const requireLead = opts.requireLead !== false
  const blocked = []
  const needsConfirm = []

  if (!items.length) blocked.push(issue('empty_plan', '沒有要排的貼文。'))

  if (accounts) {
    const foreign = [...new Set(items.map((i) => i.account_id).filter((id) => !accounts.includes(id)))]
    if (foreign.length) {
      blocked.push(issue('unknown_account', `這些帳號不在你連結的清單裡，不能操作：${foreign.join('、')}。只操作 list_accounts 回來的帳號。`, { accounts: foreign }))
    }
  }

  const seenText = new Map()
  for (const [idx, it] of items.entries()) {
    const t = Date.parse(it.publish_at)
    if (Number.isNaN(t)) { blocked.push(issue('invalid_publish_at', `第 ${idx + 1} 篇的時間看不懂：${it.publish_at}。要用 ISO 8601 含時區，例如 2026-12-11T21:00:00+08:00。`, { index: idx })); continue }
    if (!/([+-]\d{2}:\d{2}|Z)$/.test(String(it.publish_at))) blocked.push(issue('missing_offset', `第 ${idx + 1} 篇的時間沒有時區：${it.publish_at}。`, { index: idx }))
    if (requireLead) {
      if (t <= now.getTime()) blocked.push(issue('publish_at_in_past', `第 ${idx + 1} 篇排在過去：${it.publish_at}。`, { index: idx }))
      else if (t - now.getTime() < LIMITS.min_lead_minutes * 60000) blocked.push(issue('too_soon', `第 ${idx + 1} 篇離現在不到 ${LIMITS.min_lead_minutes} 分鐘，伺服器會當成「立刻發」。排程請排在 ${LIMITS.min_lead_minutes} 分鐘之後，或明講要立刻發。`, { index: idx }))
    }
    const key = `${it.account_id}|${String(it.text || '').trim()}`
    if (it.text && seenText.has(key)) blocked.push(issue('duplicate_text', `第 ${idx + 1} 篇跟第 ${seenText.get(key) + 1} 篇文字完全一樣。重複內容有被當成垃圾訊息的風險。`, { index: idx }))
    else seenText.set(key, idx)
  }

  const all = [
    ...items.map((i, idx) => ({ ...i, _new: true, _idx: idx })),
    ...existing.map((e) => ({ ...e, _new: false })),
  ].filter((i) => !Number.isNaN(Date.parse(i.publish_at)))

  const byAccount = new Map()
  for (const it of all) {
    if (!byAccount.has(it.account_id)) byAccount.set(it.account_id, [])
    byAccount.get(it.account_id).push(it)
  }

  for (const [account, list] of byAccount) {
    list.sort((a, b) => Date.parse(a.publish_at) - Date.parse(b.publish_at))

    // per local day
    const perDay = new Map()
    for (const it of list) {
      const day = localParts(timeZone, new Date(it.publish_at)).date
      perDay.set(day, (perDay.get(day) || 0) + 1)
    }
    for (const [day, count] of perDay) {
      if (count > LIMITS.skill_hard_posts_per_day) {
        blocked.push(issue('over_daily_hard_cap', `帳號 ${account} 在 ${day} 排了 ${count} 篇，超過這個 skill 的每日上限 ${LIMITS.skill_hard_posts_per_day} 篇。一天超過 10 篇的成效資料不可靠，這裡不排。`, { account, day, count }))
      } else if (count > LIMITS.default_posts_per_day && !confirm.over_default) {
        needsConfirm.push(issue('over_default_cadence', `帳號 ${account} 在 ${day} 排了 ${count} 篇，超過預設的每天 ${LIMITS.default_posts_per_day} 篇。確定要這麼密嗎？`, { account, day, count }))
      }
    }

    // gap between neighbours
    for (let i = 1; i < list.length; i++) {
      if (!list[i]._new && !list[i - 1]._new) continue
      const gap = (Date.parse(list[i].publish_at) - Date.parse(list[i - 1].publish_at)) / 60000
      if (gap < LIMITS.min_gap_minutes) {
        blocked.push(issue('too_close', `帳號 ${account} 有兩篇只隔 ${Math.round(gap)} 分鐘（${list[i - 1].publish_at} 與 ${list[i].publish_at}），至少要隔 ${LIMITS.min_gap_minutes} 分鐘。`, { account }))
      }
    }

    // rolling 24 hours against the platform ceiling
    let lo = 0
    for (let hi = 0; hi < list.length; hi++) {
      while (Date.parse(list[hi].publish_at) - Date.parse(list[lo].publish_at) >= 24 * 3600000) lo++
      if (hi - lo + 1 > LIMITS.platform_posts_per_24h) {
        blocked.push(issue('over_platform_limit', `帳號 ${account} 在任何連續 24 小時內超過 Threads 官方 API 上限 ${LIMITS.platform_posts_per_24h} 篇。`, { account }))
        break
      }
    }

    // night hours
    const night = list.filter((it) => it._new).filter((it) => {
      const h = localParts(timeZone, new Date(it.publish_at)).hour
      return h >= LIMITS.night_start_hour && h < LIMITS.night_end_hour
    })
    if (night.length && !confirm.night) {
      needsConfirm.push(issue('night_hours', `帳號 ${account} 有 ${night.length} 篇排在凌晨 0 點到 6 點之間。確定要在這個時間發嗎？`, { account, count: night.length }))
    }
  }

  return { ok: blocked.length === 0 && needsConfirm.length === 0, blocked, needs_confirm: needsConfirm }
}

// Cloud patrol settings check.
// s: { keywords, daily_cap, review_before_reply, plan, days_since_first_enabled, confirm_review_off }
export function checkPatrol(s) {
  const blocked = []
  const needsConfirm = []
  const keywords = (s.keywords || []).map((k) => String(k).trim()).filter(Boolean)
  const plan = String(s.plan || 'trial').toLowerCase()
  const cap = LIMITS.patrol_cap_by_plan[plan] ?? LIMITS.patrol_cap_by_plan.trial
  const dailyCap = s.daily_cap ?? LIMITS.patrol_default_daily_cap
  const review = s.review_before_reply !== false

  if (keywords.length < 1) blocked.push(issue('no_keywords', '至少要 1 個關鍵字。3 到 5 個效果最好。'))
  if (keywords.length > LIMITS.patrol_keywords_max) blocked.push(issue('too_many_keywords', `關鍵字最多 ${LIMITS.patrol_keywords_max} 個，你給了 ${keywords.length} 個。`))
  if (!Number.isInteger(dailyCap) || dailyCap < 1) blocked.push(issue('invalid_daily_cap', '每日上限要是 1 以上的整數。'))
  else if (dailyCap > cap) blocked.push(issue('over_plan_cap', `每日上限 ${dailyCap} 超過你的方案上限 ${cap}。`, { cap }))

  const sensitive = keywords.filter((k) => SENSITIVE_KEYWORDS.test(k))
  if (sensitive.length && !review) {
    blocked.push(issue('sensitive_needs_review', `關鍵字「${sensitive.join('、')}」屬於政治、醫療療效或投資報酬這類高風險話題，一定要先審再送，不能關掉審核。`, { keywords: sensitive }))
  } else if (sensitive.length) {
    needsConfirm.push(issue('sensitive_keywords', `關鍵字「${sensitive.join('、')}」屬於高風險話題。確定要用嗎？審核會保持開啟。`, { keywords: sensitive }))
  }

  const days = s.days_since_first_enabled ?? 0
  if (!review && days < LIMITS.review_first_days && !s.confirm_review_off) {
    needsConfirm.push(issue('review_off_too_early', `海巡開始還不到 ${LIMITS.review_first_days} 天就要關掉「先審再送」。建議先看過一週的草稿再決定。確定要關嗎？`))
  }

  return {
    ok: blocked.length === 0 && needsConfirm.length === 0,
    blocked,
    needs_confirm: needsConfirm,
    effective: { keywords, daily_cap: dailyCap, review_before_reply: review, plan_cap: cap },
  }
}

// "Publish right now" is only allowed when the user said so in this very turn.
export function checkPublishNow({ confirmed_this_turn: confirmed } = {}) {
  if (confirmed) return { ok: true, blocked: [], needs_confirm: [] }
  return {
    ok: false,
    blocked: [],
    needs_confirm: [issue('publish_now_needs_confirm', '立刻發文不能撤回。請你在這一輪明講「現在發」，並先看過全文。')],
  }
}
