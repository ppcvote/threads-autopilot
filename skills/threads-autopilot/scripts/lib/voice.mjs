// Voice learning: turns a pile of your own posts (with or without metrics) into
// the statistics behind a voice profile. The qualitative reading is left to the
// AI. The numbers come from here so they are not model impressions.

import {
  features, median, quantile, round, share, localParts,
  OPENING_TYPES, OPENING_LABELS_ZH, charLen,
} from './text.mjs'

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : (typeof v === 'string' && v.trim() !== '' && Number.isFinite(+v) ? +v : null))

// Accepts: a MindThread get_top_posts result ({ ok, data: { posts } } or the MCP
// structuredContent wrapper), { posts: [...] }, a plain array of post objects, or
// an array of strings (pasted posts with no metrics).
export function normalizePosts(input) {
  let list = input
  if (input && !Array.isArray(input)) {
    list = input.structuredContent?.data?.posts || input.data?.posts || input.posts || input.items || []
  }
  if (!Array.isArray(list)) return []
  return list
    .map((p) => {
      if (typeof p === 'string') return { id: null, text: p, views: null, likes: null, replies: null, reposts: null, quotes: null, published_at: null, topic: null }
      const text = p.text ?? p.content ?? p.caption ?? ''
      return {
        id: p.post_id ?? p.id ?? null,
        text: String(text),
        views: num(p.views ?? p.view_count),
        likes: num(p.likes ?? p.like_count),
        replies: num(p.replies ?? p.reply_count),
        reposts: num(p.reposts ?? p.repost_count),
        quotes: num(p.quotes ?? p.quote_count),
        published_at: p.published_at ?? p.posted_at ?? p.timestamp ?? p.created_at ?? null,
        topic: p.topic ?? null,
      }
    })
    .filter((p) => p.text.trim())
}

// topics: { "題材名": ["關鍵字", ...] }. First topic with a keyword hit wins.
export function tagTopics(posts, topics) {
  if (!topics) return posts
  return posts.map((p) => {
    if (p.topic) return p
    for (const [name, words] of Object.entries(topics)) {
      if (words.some((w) => p.text.includes(w))) return { ...p, topic: name }
    }
    return { ...p, topic: '其他' }
  })
}

function groupStats(posts, keyFn, overallMedianViews) {
  const groups = new Map()
  for (const p of posts) {
    const k = keyFn(p)
    if (k === null || k === undefined) continue
    if (!groups.has(k)) groups.set(k, [])
    groups.get(k).push(p)
  }
  const out = []
  for (const [key, list] of groups) {
    const mv = median(list.map((p) => p.views))
    out.push({
      key,
      count: list.length,
      share: share(list.length, posts.length),
      median_views: mv === null ? null : round(mv, 0),
      relative_views: mv !== null && overallMedianViews ? round(mv / overallMedianViews, 2) : null,
    })
  }
  return out.sort((a, b) => b.count - a.count || String(a.key).localeCompare(String(b.key)))
}

export function voiceStats(rawPosts, opts = {}) {
  const timeZone = opts.timeZone || 'Asia/Taipei'
  const posts = tagTopics(normalizePosts(rawPosts), opts.topics).map((p) => ({ ...p, f: features(p.text) }))
  const n = posts.length
  const withViews = posts.filter((p) => p.views !== null)
  const hasMetrics = withViews.length >= Math.max(3, Math.ceil(n / 2))
  const overall = hasMetrics ? median(withViews.map((p) => p.views)) : null

  const chars = posts.map((p) => p.f.chars)
  const stats = {
    sample: {
      posts: n,
      with_metrics: withViews.length,
      has_metrics: hasMetrics,
      time_zone: timeZone,
      caveats: [],
    },
    length: {
      min: Math.min(...chars, Infinity) === Infinity ? null : Math.min(...chars),
      median: round(median(chars), 0),
      p75: round(quantile(chars, 0.75), 0),
      max: chars.length ? Math.max(...chars) : null,
      median_lines: round(median(posts.map((p) => p.f.lines)), 0),
    },
    habits: {
      emoji_rate: share(posts.filter((p) => p.f.emoji).length, n),
      hashtag_rate: share(posts.filter((p) => p.f.hashtags > 0).length, n),
      link_rate: share(posts.filter((p) => p.f.links > 0).length, n),
      question_end_rate: share(posts.filter((p) => p.f.question_end).length, n),
      bait_end_rate: share(posts.filter((p) => p.f.bait_end).length, n),
    },
    median_views: overall === null ? null : round(overall, 0),
    openings: groupStats(posts, (p) => p.f.opening, overall).map((g) => ({ ...g, label: OPENING_LABELS_ZH[g.key] })),
    topics: posts.some((p) => p.topic) ? groupStats(posts, (p) => p.topic, overall) : [],
    hours: [],
    top_vs_bottom: null,
    best_posts: [],
  }

  if (n < 10) stats.sample.caveats.push('樣本少於 10 篇，下面的比例只能當參考，先不要當成規律。')
  if (!hasMetrics) stats.sample.caveats.push('沒有成效數字，只統計寫法，不比較哪種寫法表現好。')
  if (n >= 50) stats.sample.caveats.push('MindThread 一次最多回 50 篇排名在前的貼文，這份統計看不到排名更後面的貼文。')

  const dated = posts.filter((p) => p.published_at && !Number.isNaN(Date.parse(p.published_at)))
  if (dated.length) {
    stats.hours = groupStats(dated, (p) => localParts(timeZone, new Date(p.published_at)).hour, overall)
      .map((g) => ({ ...g, key: `${String(g.key).padStart(2, '0')}:00` }))
      .sort((a, b) => a.key.localeCompare(b.key))
  }

  if (hasMetrics && withViews.length >= 6) {
    const ranked = [...withViews].sort((a, b) => b.views - a.views)
    const third = Math.max(2, Math.floor(ranked.length / 3))
    const top = ranked.slice(0, third)
    const bottom = ranked.slice(-third)
    const side = (list) => ({
      posts: list.length,
      median_views: round(median(list.map((p) => p.views)), 0),
      median_chars: round(median(list.map((p) => p.f.chars)), 0),
      emoji_rate: share(list.filter((p) => p.f.emoji).length, list.length),
      link_rate: share(list.filter((p) => p.f.links > 0).length, list.length),
      question_end_rate: share(list.filter((p) => p.f.question_end).length, list.length),
      bait_end_rate: share(list.filter((p) => p.f.bait_end).length, list.length),
      openings: Object.fromEntries(OPENING_TYPES.map((t) => [t, share(list.filter((p) => p.f.opening === t).length, list.length)])),
    })
    const t = side(top)
    const b = side(bottom)
    const signals = []
    for (const type of OPENING_TYPES) {
      const diff = round(t.openings[type] - b.openings[type], 2)
      if (Math.abs(diff) >= 0.2) {
        signals.push(diff > 0
          ? `「${OPENING_LABELS_ZH[type]}」開頭在高成效貼文佔 ${pct(t.openings[type])}，低成效只佔 ${pct(b.openings[type])}。`
          : `「${OPENING_LABELS_ZH[type]}」開頭在低成效貼文佔 ${pct(b.openings[type])}，高成效只佔 ${pct(t.openings[type])}。`)
      }
    }
    if (t.median_chars && b.median_chars && Math.abs(t.median_chars - b.median_chars) / Math.max(t.median_chars, b.median_chars) >= 0.25) {
      signals.push(`高成效貼文長度中位數 ${t.median_chars} 字，低成效 ${b.median_chars} 字。`)
    }
    if (Math.abs(t.link_rate - b.link_rate) >= 0.2) signals.push(`帶連結的比例：高成效 ${pct(t.link_rate)}，低成效 ${pct(b.link_rate)}。`)
    if (Math.abs(t.bait_end_rate - b.bait_end_rate) >= 0.2) signals.push(`結尾索取互動的比例：高成效 ${pct(t.bait_end_rate)}，低成效 ${pct(b.bait_end_rate)}。`)
    if (Math.abs(t.question_end_rate - b.question_end_rate) >= 0.2) signals.push(`結尾是問句的比例：高成效 ${pct(t.question_end_rate)}，低成效 ${pct(b.question_end_rate)}。`)
    if (Math.abs(t.emoji_rate - b.emoji_rate) >= 0.2) signals.push(`用表情符號的比例：高成效 ${pct(t.emoji_rate)}，低成效 ${pct(b.emoji_rate)}。`)
    stats.top_vs_bottom = { top: t, bottom: b, signals, note: '這是相關，不是因果。同一個帳號裡的比較，樣本小時差距可能只是巧合。' }
    stats.best_posts = ranked.slice(0, 3).map((p) => ({ views: p.views, opening: p.f.opening, chars: p.f.chars, first_line: firstLineOf(p.text) }))
  }

  return stats
}

function rel(x) {
  return x === null || x === undefined ? '沒資料' : x.toFixed(2)
}

function pct(x) {
  return `${Math.round(x * 100)}%`
}

function firstLineOf(text) {
  const l = String(text).split(/\r?\n/).map((s) => s.trim()).filter(Boolean)[0] || ''
  return charLen(l) > 40 ? Array.from(l).slice(0, 40).join('') + '…' : l
}

// Markdown block that goes into the "統計" section of a voice profile.
export function renderVoiceStats(stats, handle = '你的帳號') {
  const L = []
  L.push(`## 統計（腳本算的，不是 AI 的印象）`)
  L.push('')
  L.push(`帳號：${handle}。樣本 ${stats.sample.posts} 篇，其中 ${stats.sample.with_metrics} 篇有成效數字。時區 ${stats.sample.time_zone}。`)
  for (const c of stats.sample.caveats) L.push(`注意：${c}`)
  L.push('')
  L.push(`- 長度：中位數 ${stats.length.median} 字，最短 ${stats.length.min} 字，最長 ${stats.length.max} 字，四分之三的貼文在 ${stats.length.p75} 字以內。行數中位數 ${stats.length.median_lines} 行。`)
  L.push(`- 習慣：用表情符號 ${pct(stats.habits.emoji_rate)}，帶主題標籤 ${pct(stats.habits.hashtag_rate)}，帶連結 ${pct(stats.habits.link_rate)}，結尾是問句 ${pct(stats.habits.question_end_rate)}，結尾索取互動 ${pct(stats.habits.bait_end_rate)}。`)
  if (stats.median_views !== null) L.push(`- 每篇觀看中位數：${stats.median_views}。`)
  L.push('')
  L.push('| 開頭類型 | 篇數 | 佔比 | 觀看中位數 | 相對觀看（1.00＝你平常） |')
  L.push('|---|---|---|---|---|')
  for (const o of stats.openings) L.push(`| ${o.label} | ${o.count} | ${pct(o.share)} | ${o.median_views ?? '沒資料'} | ${rel(o.relative_views)} |`)
  if (stats.topics.length) {
    L.push('')
    L.push('| 題材 | 篇數 | 佔比 | 觀看中位數 | 相對觀看 |')
    L.push('|---|---|---|---|---|')
    for (const t of stats.topics) L.push(`| ${t.key} | ${t.count} | ${pct(t.share)} | ${t.median_views ?? '沒資料'} | ${rel(t.relative_views)} |`)
  }
  if (stats.hours.length) {
    L.push('')
    L.push('| 發文時段 | 篇數 | 觀看中位數 | 相對觀看 |')
    L.push('|---|---|---|---|')
    for (const h of stats.hours) L.push(`| ${h.key} | ${h.count} | ${h.median_views ?? '沒資料'} | ${rel(h.relative_views)} |`)
  }
  if (stats.top_vs_bottom) {
    const { top, bottom, signals, note } = stats.top_vs_bottom
    L.push('')
    L.push(`### 高成效與低成效的差別（前 ${top.posts} 篇對後 ${bottom.posts} 篇）`)
    L.push('')
    L.push(`高成效觀看中位數 ${top.median_views}，低成效 ${bottom.median_views}。`)
    if (signals.length) for (const s of signals) L.push(`- ${s}`)
    else L.push('- 兩組在開頭、長度、連結、結尾上沒有明顯差別。')
    L.push('')
    L.push(note)
  }
  return L.join('\n') + '\n'
}
