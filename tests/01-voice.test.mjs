// Scenario 1: learn a voice from past posts and their results.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { voiceStats, normalizePosts, renderVoiceStats } from '../skills/threads-autopilot/scripts/lib/voice.mjs'
import { openingType, features, charLen } from '../skills/threads-autopilot/scripts/lib/text.mjs'

const load = (name) => JSON.parse(readFileSync(new URL(`../examples/${name}/posts.json`, import.meta.url), 'utf8'))
const topics = (name) => JSON.parse(readFileSync(new URL(`../examples/${name}/topics.json`, import.meta.url), 'utf8'))

test('reads the exact shape MindThread get_top_posts returns', () => {
  const posts = normalizePosts(load('personal-brand'))
  assert.equal(posts.length, 18)
  assert.ok(posts.every((p) => typeof p.text === 'string' && Number.isFinite(p.views) && p.published_at))
})

test('also reads the MCP structuredContent wrapper, a bare array and pasted strings', () => {
  const raw = load('personal-brand')
  assert.equal(normalizePosts({ structuredContent: raw }).length, 18)
  assert.equal(normalizePosts(raw.data.posts).length, 18)
  const pasted = normalizePosts(['第一篇', '第二篇', '   '])
  assert.equal(pasted.length, 2)
  assert.equal(pasted[0].views, null)
})

test('classifies opening types', () => {
  assert.equal(openingType('3 個我每天都在用的外掛'), 'list')
  assert.equal(openingType('你喝咖啡加不加糖？\n我們吵了一早上'), 'question')
  assert.equal(openingType('我以為資深設計師是畫得比較快。'), 'contrast')
  assert.equal(openingType('昨天面試一位新人，作品集做得很漂亮。'), 'scene')
  assert.equal(openingType('作品集放 20 個案子的人，通常拿不到面試。'), 'number')
  assert.equal(openingType('工具會換，判斷力不會過期。'), 'statement')
  assert.equal(openingType('5 things I learned this year'), 'list')
})

test('counts characters by code point and detects engagement-bait endings', () => {
  assert.equal(charLen('脆👍a'), 3)
  assert.equal(features('很重要。\n留言告訴我你的看法').bait_end, true)
  assert.equal(features('店裡要不要放插座？\n你們會怎麼選？').bait_end, false)
  assert.equal(features('Great tips.\nLet me know in the comments').bait_end, true)
})

test('personal brand: finds which openings and topics perform', () => {
  const s = voiceStats(load('personal-brand'), { topics: topics('personal-brand') })
  assert.equal(s.sample.posts, 18)
  assert.equal(s.sample.has_metrics, true)
  assert.equal(s.median_views, 2050)
  const by = Object.fromEntries(s.openings.map((o) => [o.key, o]))
  assert.ok(by.scene.relative_views > 1.5, 'scene openings do well')
  assert.ok(by.list.relative_views < 0.5, 'list openings do poorly')
  const topic = Object.fromEntries(s.topics.map((t) => [t.key, t]))
  assert.ok(topic['職涯'].relative_views > topic['設計觀念'].relative_views)
  assert.ok(topic['設計觀念'].relative_views > topic['工具'].relative_views)
})

test('top third against bottom third produces concrete signals', () => {
  const s = voiceStats(load('personal-brand'))
  const tb = s.top_vs_bottom
  assert.equal(tb.top.posts, 6)
  assert.equal(tb.bottom.posts, 6)
  assert.ok(tb.top.median_views > tb.bottom.median_views * 3)
  assert.equal(tb.top.link_rate, 0)
  assert.ok(tb.bottom.link_rate > 0.3)
  assert.ok(tb.signals.some((x) => x.includes('連結')))
  assert.ok(tb.signals.some((x) => x.includes('索取互動')))
  assert.match(tb.note, /相關，不是因果/)
})

test('hour statistics use the account time zone, not UTC', () => {
  const s = voiceStats(load('personal-brand'), { timeZone: 'Asia/Taipei' })
  const hours = s.hours.map((h) => h.key)
  assert.deepEqual(hours, ['09:00', '12:00', '21:00', '22:00'])
  const utc = voiceStats(load('personal-brand'), { timeZone: 'UTC' })
  assert.ok(utc.hours.some((h) => h.key === '13:00'))
})

test('small samples and missing metrics are flagged instead of over-read', () => {
  const few = voiceStats(['只有一篇', '第二篇', '第三篇'])
  assert.equal(few.sample.has_metrics, false)
  assert.equal(few.top_vs_bottom, null)
  assert.equal(few.median_views, null)
  assert.ok(few.sample.caveats.some((c) => c.includes('少於 10 篇')))
  assert.ok(few.sample.caveats.some((c) => c.includes('沒有成效數字')))
  assert.ok(few.openings.every((o) => o.relative_views === null))
})

test('fifty posts triggers the "only the top 50" caveat', () => {
  const many = Array.from({ length: 50 }, (_, i) => ({ text: `貼文 ${i} 內容不一樣`, views: 100 + i, published_at: '2026-11-01T12:00:00Z' }))
  const s = voiceStats(many)
  assert.ok(s.sample.caveats.some((c) => c.includes('50 篇')))
})

test('all three sample accounts render a statistics block', () => {
  for (const name of ['personal-brand', 'small-shop', 'professional-service']) {
    const md = renderVoiceStats(voiceStats(load(name), { topics: topics(name) }), '@demo')
    assert.match(md, /## 統計/)
    assert.match(md, /高成效與低成效的差別/)
    assert.doesNotMatch(md, /undefined|NaN/)
  }
})
