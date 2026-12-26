// Weekly report: this week against the four weeks before it, from numbers the
// AI read through MindThread (or that you pasted). No promises, no "guaranteed".

import { normalizePosts } from './voice.mjs'
import { features, median, round, localParts, OPENING_LABELS_ZH, charLen } from './text.mjs'

const MIN_SAMPLE = 5

function headOf(text) {
  const l = String(text).split(/\r?\n/).map((s) => s.trim()).filter(Boolean)[0] || ''
  return charLen(l) > 30 ? Array.from(l).slice(0, 30).join('') + '…' : l
}

// input: { week_end: 'YYYY-MM-DD', posts: [...last 35 days...], patrol: { replies, views, likes },
//          events: [{ type }], queued: number, posts_per_day: number, time_zone }
export function weeklyReport(input) {
  const timeZone = input.time_zone || 'Asia/Taipei'
  const end = input.week_end ? Date.parse(`${input.week_end}T23:59:59Z`) : Date.now()
  const weekStart = end - 7 * 86400000
  const baseStart = end - 35 * 86400000
  const posts = normalizePosts(input.posts || []).filter((p) => p.published_at && !Number.isNaN(Date.parse(p.published_at)))
    .map((p) => ({ ...p, t: Date.parse(p.published_at), f: features(p.text) }))
  const week = posts.filter((p) => p.t > weekStart && p.t <= end)
  const base = posts.filter((p) => p.t > baseStart && p.t <= weekStart)

  const mv = (list) => median(list.map((p) => p.views).filter((v) => v !== null))
  const weekMedian = mv(week)
  const baseMedian = mv(base)
  const change = weekMedian !== null && baseMedian ? round((weekMedian - baseMedian) / baseMedian, 2) : null
  const enough = week.length >= MIN_SAMPLE && base.length >= MIN_SAMPLE

  const ranked = [...week].filter((p) => p.views !== null).sort((a, b) => b.views - a.views)
  const pick = (p) => ({ first_line: headOf(p.text), views: p.views, opening: p.f.opening, opening_label: OPENING_LABELS_ZH[p.f.opening], chars: p.f.chars, hour: localParts(timeZone, new Date(p.t)).hour })
  const best = ranked.slice(0, 3).map(pick)
  const worst = ranked.length > 3 ? ranked.slice(-Math.min(3, ranked.length - 3)).reverse().map(pick) : []

  const failures = (input.events || []).filter((e) => e.type === 'post.failed').length
  const tokenExpiring = (input.events || []).some((e) => e.type === 'token.expiring')
  const perDay = input.posts_per_day || (week.length ? round(week.length / 7, 1) : 1)
  const queueDays = input.queued !== undefined && perDay ? round(input.queued / perDay, 1) : null

  const findings = []
  const suggestions = []

  if (!enough) {
    findings.push(`這週 ${week.length} 篇，前四週 ${base.length} 篇。樣本太少（任一邊少於 ${MIN_SAMPLE} 篇），先不下結論。`)
  } else if (change !== null) {
    const dir = change > 0.1 ? '比前四週高' : change < -0.1 ? '比前四週低' : '跟前四週差不多'
    findings.push(`這週每篇觀看中位數 ${round(weekMedian, 0)}，前四週是 ${round(baseMedian, 0)}，${dir}（${change >= 0 ? '+' : ''}${Math.round(change * 100)}%）。單週起伏很正常，連續幾週同方向才算趨勢。`)
  }

  if (best.length && enough) {
    const counts = {}
    for (const b of best) counts[b.opening] = (counts[b.opening] || 0) + 1
    const [topOpening, c] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]
    if (c >= 2) {
      findings.push(`這週最好的三篇裡有 ${c} 篇是「${OPENING_LABELS_ZH[topOpening]}」開頭。`)
      suggestions.push(`下週多排一篇「${OPENING_LABELS_ZH[topOpening]}」開頭，但不要連續兩篇都用。`)
    }
  }
  if (worst.length && enough) {
    const linky = week.filter((p) => p.f.links > 0)
    const noLink = week.filter((p) => p.f.links === 0)
    if (linky.length >= 2 && noLink.length >= 2 && mv(linky) < mv(noLink) * 0.8) {
      findings.push(`帶連結的 ${linky.length} 篇觀看中位數 ${round(mv(linky), 0)}，不帶連結的是 ${round(mv(noLink), 0)}。`)
      suggestions.push('連結改放到自己貼文的第一則留言，正文先把話講完。')
    }
    const bait = week.filter((p) => p.f.bait_end)
    if (bait.length >= 2) suggestions.push(`這週有 ${bait.length} 篇結尾在索取互動。改成在正文問一個具體的問題。`)
  }

  if (failures) { findings.push(`這週有 ${failures} 篇發文失敗。`); suggestions.push('到 mindthread.tw 看失敗原因。如果是授權問題，重新連結帳號。') }
  if (tokenExpiring) suggestions.push('Threads 授權快到期了，到 mindthread.tw 重新連結帳號。')
  if (queueDays !== null && queueDays < 3) suggestions.push(`佇列只剩 ${input.queued} 篇，大約撐 ${queueDays} 天。這週要補稿。`)
  if (input.patrol && input.patrol.replies) {
    findings.push(`海巡這週送出 ${input.patrol.replies} 則回覆，共 ${input.patrol.views ?? '沒資料'} 次觀看、${input.patrol.likes ?? '沒資料'} 個讚。這是回覆本身的觀看，不等於你自己貼文的觀看會變高。`)
  }
  if (!suggestions.length) suggestions.push('照原本的日曆繼續，再看一週。')

  return {
    period: { week_end: input.week_end || new Date(end).toISOString().slice(0, 10), time_zone: timeZone },
    numbers: {
      posts_this_week: week.length,
      posts_baseline: base.length,
      median_views_this_week: weekMedian === null ? null : round(weekMedian, 0),
      median_views_baseline: baseMedian === null ? null : round(baseMedian, 0),
      change,
      enough_sample: enough,
      failures,
      queued: input.queued ?? null,
      queue_days_left: queueDays,
    },
    best,
    worst,
    findings: findings.slice(0, 5),
    suggestions: suggestions.slice(0, 3),
    disclaimer: '沒有人能保證觸及。Meta 官方也寫明不能承諾任何一篇貼文會觸及特定人數。這份週報只描述你帳號自己的數字。',
  }
}

export function renderWeeklyReport(r, handle = '你的帳號') {
  const n = r.numbers
  const L = []
  L.push(`# 週報：${handle}（到 ${r.period.week_end} 為止的 7 天）`)
  L.push('')
  L.push('## 三個數字')
  L.push('')
  L.push(`- 這週發了 ${n.posts_this_week} 篇（前四週共 ${n.posts_baseline} 篇）。`)
  L.push(`- 每篇觀看中位數 ${n.median_views_this_week ?? '沒資料'}（前四週 ${n.median_views_baseline ?? '沒資料'}${n.change !== null && n.enough_sample ? `，${n.change >= 0 ? '+' : ''}${Math.round(n.change * 100)}%` : ''}）。`)
  L.push(`- 佇列還有 ${n.queued ?? '沒資料'} 篇${n.queue_days_left !== null ? `，大約撐 ${n.queue_days_left} 天` : ''}。發文失敗 ${n.failures} 篇。`)
  L.push('')
  L.push('## 發現')
  L.push('')
  for (const f of r.findings) L.push(`- ${f}`)
  if (r.best.length) {
    L.push('')
    L.push('| 這週最好 | 觀看 | 開頭類型 | 字數 | 發文時段 |')
    L.push('|---|---|---|---|---|')
    for (const b of r.best) L.push(`| ${b.first_line} | ${b.views} | ${b.opening_label} | ${b.chars} | ${String(b.hour).padStart(2, '0')}:00 |`)
  }
  if (r.worst.length) {
    L.push('')
    L.push('| 這週最弱 | 觀看 | 開頭類型 | 字數 | 發文時段 |')
    L.push('|---|---|---|---|---|')
    for (const b of r.worst) L.push(`| ${b.first_line} | ${b.views} | ${b.opening_label} | ${b.chars} | ${String(b.hour).padStart(2, '0')}:00 |`)
  }
  L.push('')
  L.push('## 下週建議')
  L.push('')
  r.suggestions.forEach((s, i) => L.push(`${i + 1}. ${s}`))
  L.push('')
  L.push(r.disclaimer)
  return L.join('\n') + '\n'
}
