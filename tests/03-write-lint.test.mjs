// Scenario 3: write one post. Three hooks to pick from, then the linter.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { lintPost, checkDraftPack, numbersIn } from '../skills/threads-autopilot/scripts/lib/lint.mjs'

const facts = ['做設計 8 年', '作品集放 3 個案子']
const codes = (list) => list.map((x) => x.code)

test('a clean post in the account voice passes with no warnings', () => {
  const r = lintPost('上週帶新人改一張稿，我講了三次他還是改錯。\n第四次我沒講怎麼改，只講這個頁面是給第一次來的人看的。\n\n原來我一直在交代做什麼，沒交代為什麼。', { facts })
  assert.equal(r.ok, true)
  assert.deepEqual(r.warnings, [])
  assert.equal(r.info.opening, 'scene')
})

test('blocks a post over 500 characters', () => {
  const r = lintPost('字'.repeat(501))
  assert.equal(r.ok, false)
  assert.ok(codes(r.errors).includes('too_long'))
  assert.equal(lintPost('字'.repeat(500)).ok, true)
})

test('blocks more than 5 links, warns about any link in the body', () => {
  const six = Array.from({ length: 6 }, (_, i) => `https://example.com/${i}`).join('\n')
  assert.ok(codes(lintPost(`看這些\n${six}`).errors).includes('too_many_links'))
  const one = lintPost('新菜單在這 https://example.com/menu')
  assert.equal(one.ok, true)
  assert.ok(codes(one.warnings).includes('external_link_in_body'))
})

test('blocks numbers that are not in the facts list', () => {
  const bad = lintPost('我們幫 300 位客戶成長了 47%。', { facts })
  assert.equal(bad.ok, false)
  const e = bad.errors.find((x) => x.code === 'unsourced_number')
  assert.deepEqual(e.numbers.sort(), ['300位', '47%'])
  const good = lintPost('做設計 8 年，我最常改的東西只有一個：字的大小。', { facts })
  assert.equal(good.ok, true)
})

test('with an empty facts list numbers are flagged for the human instead of passing silently', () => {
  const r = lintPost('一杯手沖秤 15 克豆子。')
  assert.equal(r.ok, true)
  const w = r.warnings.find((x) => x.code === 'numbers_unchecked')
  assert.ok(w)
  assert.deepEqual(w.numbers, ['15'])
})

test('list markers, dates and clock times are not treated as claims', () => {
  assert.deepEqual(numbersIn('1. 水溫\n2、研磨\n3) 悶蒸'), [])
  assert.deepEqual(numbersIn('2026-12-11 晚上 21:00 開賣，12 月 24 日截止'), [])
  assert.deepEqual(numbersIn('詳情 https://example.com/2026/123'), [])
  assert.deepEqual(numbersIn('省下 1,200 元'), ['1200元'])
})

test('blocks banned phrases from the voice profile', () => {
  const r = lintPost('我們是全台最好喝的咖啡。', { banned: ['全台最好喝'] })
  assert.equal(r.ok, false)
  assert.ok(codes(r.errors).includes('banned_phrase'))
})

test('warns about engagement bait, stock openings, AI tone, markdown and hashtag piles', () => {
  const r = lintPost('在這個 AI 時代，設計師更需要學習。\n值得注意的是 **工具** 一直在變。\n#設計 #職涯 #學習\n留言告訴我你的看法')
  const w = codes(r.warnings)
  for (const c of ['engagement_bait_ending', 'stock_scene_opening', 'ai_tone', 'markdown', 'multiple_hashtags']) assert.ok(w.includes(c), c)
  assert.equal(r.ok, true, 'warnings do not block')
})

test('warns when the last two posts opened the same way', () => {
  const text = '我以為資深是畫得比較快。'
  assert.ok(codes(lintPost(text, { recentOpenings: ['contrast', 'contrast'] }).warnings).includes('repeated_opening'))
  assert.ok(!codes(lintPost(text, { recentOpenings: ['scene', 'contrast'] }).warnings).includes('repeated_opening'))
})

test('an empty post is blocked', () => {
  assert.ok(codes(lintPost('   ').errors).includes('empty'))
})

test('a draft pack needs exactly 3 hooks of 3 different types, each with a reason', () => {
  const pack = {
    hooks: [
      { type: 'scene', text: '上週帶新人改一張稿。', why: '場景開頭相對觀看最高' },
      { type: 'contrast', text: '帶新人不是教怎麼做，是講為什麼。', why: '反差開頭次高' },
      { type: 'question', text: '你被退稿時，主管有講原因嗎？', why: '提問留言多' },
    ],
    chosen: 0,
    text: '上週帶新人改一張稿。\n他改對了。',
  }
  assert.equal(checkDraftPack(pack).ok, true)
  assert.equal(checkDraftPack({ ...pack, hooks: pack.hooks.slice(0, 2) }).ok, false)
  const sameType = { ...pack, hooks: pack.hooks.map((h) => ({ ...h, type: 'scene' })) }
  assert.ok(checkDraftPack(sameType).problems.some((p) => p.includes('不同類型')))
  const noWhy = { ...pack, hooks: pack.hooks.map((h, i) => (i === 1 ? { ...h, why: '' } : h)) }
  assert.ok(checkDraftPack(noWhy).problems.some((p) => p.includes('語氣檔')))
  assert.ok(checkDraftPack({ ...pack, text: '完全不同的開頭。' }).problems.some((p) => p.includes('挑的那個開頭')))
  assert.ok(checkDraftPack({ ...pack, text: undefined }).problems.some((p) => p.includes('沒有全文')))
})

test('every sample draft in examples/ passes the linter against its own facts and banned list', async () => {
  const { ACCOUNTS } = await import('../examples/_fixtures.mjs')
  let checked = 0
  for (const [name, a] of Object.entries(ACCOUNTS)) {
    const packs = JSON.parse(readFileSync(new URL(`../examples/${name}/drafts.json`, import.meta.url), 'utf8')).drafts
    assert.equal(packs.length, 3)
    for (const p of packs) {
      const c = checkDraftPack(p, { facts: a.facts, banned: a.banned })
      assert.equal(c.ok, true, `${name} slot ${p.slot}: ${c.problems.join(' ')}`)
      assert.deepEqual(c.lint.warnings, [], `${name} slot ${p.slot} has warnings`)
      checked++
    }
  }
  assert.equal(checked, 9)
})
