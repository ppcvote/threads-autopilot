// Scenario 5: no MindThread key. The skill degrades instead of failing or pretending.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { writeFileSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { planSchedule, planPatrol, planAutoReply, planPublishNow, planRead, renderPlan } from '../skills/threads-autopilot/scripts/lib/plan.mjs'
import { voiceStats } from '../skills/threads-autopilot/scripts/lib/voice.mjs'
import { makeCalendar } from '../skills/threads-autopilot/scripts/lib/calendar.mjs'
import { lintPost } from '../skills/threads-autopilot/scripts/lib/lint.mjs'

const drafts = [
  { text: '今天有位客人帶了一個缺角的馬克杯來。', publish_at: '2026-12-12T20:00:00+08:00' },
  { text: '咖啡太酸不是豆子的錯，多半是水不夠熱。', publish_at: '2026-12-15T20:00:00+08:00' },
]

test('scheduling without a key returns a manual checklist and zero tool calls', () => {
  const plan = planSchedule({ hasKey: false, drafts })
  assert.equal(plan.mode, 'manual')
  assert.deepEqual(plan.calls, [])
  assert.equal(plan.manual.length, 2)
  assert.deepEqual(plan.manual[0], { n: 1, date: '2026-12-12', time: '20:00', text: drafts[0].text })
  assert.deepEqual(plan.manual[1].date, '2026-12-15')
})

test('the checklist explains how to turn automation on: trial, no credit card, MCP URL', () => {
  const plan = planSchedule({ hasKey: false, drafts })
  const steps = plan.human_steps.join('\n')
  assert.match(steps, /自己貼到 Threads/)
  assert.match(steps, /https:\/\/mindthread\.tw/)
  assert.match(steps, /14 天試用/)
  assert.match(steps, /不用信用卡/)
  assert.match(steps, /https:\/\/mindthread\.tw\/api\/mcp/)
  assert.ok(plan.notes.some((n) => n.includes('不呼叫任何工具')))
})

test('the manual checklist still refuses a draft that breaks the rules', () => {
  const plan = planSchedule({ hasKey: false, drafts: [{ text: '字'.repeat(600), publish_at: '2026-12-12T20:00:00+08:00' }] })
  assert.ok(plan.blocked.some((b) => b.code === 'lint_failed'))
})

test('patrol, auto-reply and publish-now say plainly that they need the server', () => {
  for (const plan of [
    planPatrol({ hasKey: false, keywords: ['手沖咖啡'] }),
    planAutoReply({ hasKey: false }),
    planPublishNow({ hasKey: false, text: '現在發', confirmedThisTurn: true }),
  ]) {
    assert.deepEqual(plan.calls, [])
    assert.equal(plan.blocked[0].code, 'no_key')
  }
  assert.match(planPatrol({ hasKey: false, keywords: ['a'] }).blocked[0].message, /24 小時/)
})

test('reading modes ask the human to paste posts instead of inventing data', () => {
  const plan = planRead('voice', { hasKey: false })
  assert.deepEqual(plan.calls, [])
  assert.match(plan.notes[0], /貼上自己的貼文/)
})

test('voice, calendar and writing work with pasted text and no account at all', () => {
  const pasted = ['下雨天店裡只有三個人。\n我把音樂轉小聲了一點。', '你喝咖啡加不加糖？', '很多人以為深焙比較濃。\n其實濃的是味道。']
  const stats = voiceStats(pasted)
  assert.equal(stats.sample.posts, 3)
  assert.equal(stats.sample.has_metrics, false)
  const cal = makeCalendar({ start: '2026-12-11', days: 14, density: 'light', pillars: [{ name: '店裡日常' }, { name: '沖煮知識' }] })
  assert.equal(cal.slots.length, 6)
  assert.match(cal.meta.times_source, /預設值/)
  assert.equal(lintPost(pasted[0]).ok, true)
})

test('the command line entry point prints the checklist and exits 0', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ta-nokey-'))
  const file = join(dir, 'request.json')
  writeFileSync(file, JSON.stringify({ hasKey: false, drafts }))
  const script = fileURLToPath(new URL('../skills/threads-autopilot/scripts/plan-schedule.mjs', import.meta.url))
  const r = spawnSync(process.execPath, [script, file], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /手動發文清單（沒有 MindThread 連線）/)
  assert.match(r.stdout, /第 1 篇 2026-12-12 20:00/)
  assert.doesNotMatch(r.stdout, /呼叫 /)
})

test('no file in the repository contains something that looks like a real key', () => {
  const files = ['README.md', 'README.en.md', 'INSTALL.md', 'INSTALL.en.md', 'skills/threads-autopilot/SKILL.md', 'skills/threads-autopilot/SKILL.en.md', 'skills/threads-autopilot/references/mcp-tools.md', 'prompts/chatgpt-instructions.md', 'prompts/muse-instructions.md']
  for (const f of files) {
    const t = readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')
    assert.doesNotMatch(t, /mt_(live|test)_[A-Za-z0-9]{16,}/, f)
  }
  assert.ok(renderPlan(planSchedule({ hasKey: false, drafts })).length > 0)
})
