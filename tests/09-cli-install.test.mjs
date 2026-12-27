// The skill folder has to work on its own after being copied into a skills
// directory, driven only through the command line entry points.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = fileURLToPath(new URL('..', import.meta.url))
let home
let skill
let work

const run = (script, args, cwd = work) => spawnSync(process.execPath, [join(skill, 'scripts', script), ...args], { cwd, encoding: 'utf8' })

before(() => {
  home = mkdtempSync(join(tmpdir(), 'ta-install-'))
  skill = join(home, '.claude', 'skills', 'threads-autopilot')
  work = join(home, 'work')
  cpSync(join(REPO, 'skills', 'threads-autopilot'), skill, { recursive: true })
  cpSync(join(REPO, 'examples', 'personal-brand', 'posts.json'), join(work, 'posts.json'), { recursive: true })
  cpSync(join(REPO, 'examples', 'personal-brand', 'topics.json'), join(work, 'topics.json'))
  cpSync(join(REPO, 'examples', 'personal-brand', 'facts.json'), join(work, 'facts.json'))
})

after(() => { rmSync(home, { recursive: true, force: true }) })

test('the copied folder is complete: skill file, references, scripts, tool snapshot', () => {
  for (const f of ['SKILL.md', 'SKILL.en.md', 'references/threads-rules.md', 'references/voice-profile-format.md', 'references/calendar-template.md', 'references/mcp-tools.md', 'references/guardrails.md', 'references/weekly-report-template.md', 'scripts/tools-schema.json', 'scripts/lib/plan.mjs']) {
    assert.ok(existsSync(join(skill, f)), f)
  }
})

test('voice statistics to a 14 day calendar to a schedule plan, end to end through the CLIs', () => {
  const v = run('voice-stats.mjs', ['posts.json', '--topics', 'topics.json', '--json', '--out', 'stats.json'])
  assert.equal(v.status, 0, v.stderr)
  const stats = JSON.parse(readFileSync(join(work, 'stats.json'), 'utf8'))
  assert.equal(stats.sample.posts, 18)

  const c = run('make-calendar.mjs', ['--start', '2026-12-11', '--days', '14', '--density', 'standard', '--stats', 'stats.json', '--json', '--out', 'calendar.json'])
  assert.equal(c.status, 0, c.stderr)
  const cal = JSON.parse(readFileSync(join(work, 'calendar.json'), 'utf8'))
  assert.equal(cal.slots.length, 14)
  assert.deepEqual(cal.meta.times, ['21:00', '22:00'], 'times come from the account data')
  assert.deepEqual(cal.meta.pillars.map((p) => p.name).sort(), ['工具', '職涯', '設計觀念'].sort())
  assert.ok(!cal.slots.some((s) => s.opening === 'list'), 'the weakest opening type is not scheduled')

  const text = '做設計 8 年，我最常改的東西只有一個：字的大小。\n顏色可以晚點再說。'
  writeFileSync(join(work, 'draft.txt'), text)
  const l = run('lint-post.mjs', ['draft.txt', '--facts', 'facts.json'])
  assert.equal(l.status, 0, l.stdout)
  assert.match(l.stdout, /^通過/)

  writeFileSync(join(work, 'request.json'), JSON.stringify({
    hasKey: true, mode: 'direct', account_id: 'acc_1', accounts: ['acc_1'], now: '2026-12-10T18:00:00+08:00',
    drafts: [{ text, publish_at: cal.slots[0].publish_at }], facts: JSON.parse(readFileSync(join(work, 'facts.json'), 'utf8')), dryRun: true,
  }))
  const p = run('plan-schedule.mjs', ['request.json', '--json'])
  assert.equal(p.status, 0, p.stdout + p.stderr)
  const plan = JSON.parse(p.stdout)
  const pub = plan.calls.find((x) => x.tool === 'publish')
  assert.equal(pub.arguments.publish_at, '2026-12-11T21:00:00+08:00')
  assert.equal(pub.arguments.text, text)
  assert.equal(plan.dry_run, true)
})

test('exit codes tell the agent what happened: 0 go, 1 blocked, 3 needs confirmation, 2 usage', () => {
  writeFileSync(join(work, 'bad.txt'), '我幫 300 位客戶成長 47%。')
  assert.equal(run('lint-post.mjs', ['bad.txt', '--facts', 'facts.json']).status, 1)

  const mk = (n) => ({ hasKey: true, mode: 'direct', account_id: 'a', accounts: ['a'], now: '2026-12-10T18:00:00+08:00', drafts: Array.from({ length: n }, (_, i) => ({ text: `另一篇，角度 ${String.fromCharCode(65 + i)}。`, publish_at: `2026-12-11T${String(8 + i).padStart(2, '0')}:00:00+08:00` })) })
  writeFileSync(join(work, 'twelve.json'), JSON.stringify(mk(12)))
  writeFileSync(join(work, 'five.json'), JSON.stringify(mk(5)))
  writeFileSync(join(work, 'two.json'), JSON.stringify(mk(2)))
  assert.equal(run('plan-schedule.mjs', ['twelve.json']).status, 1)
  assert.equal(run('plan-schedule.mjs', ['five.json']).status, 3)
  assert.equal(run('plan-schedule.mjs', ['two.json']).status, 0)
  assert.equal(run('plan-schedule.mjs', []).status, 2)
  assert.equal(run('voice-stats.mjs', []).status, 2)
  assert.equal(run('make-calendar.mjs', []).status, 2)
})

test('patrol, auto-reply and the weekly report run from request files', () => {
  writeFileSync(join(work, 'patrol.json'), JSON.stringify({ kind: 'patrol', hasKey: true, connection: 'oauth', account_id: 'a', accounts: ['a'], keywords: ['手沖咖啡', '咖啡豆'], plan: 'trial' }))
  const pt = run('plan-schedule.mjs', ['patrol.json'])
  assert.equal(pt.status, 0, pt.stdout)
  assert.match(pt.stdout, /呼叫 set_cloud_patrol/)
  assert.match(pt.stdout, /"enabled":false/)

  writeFileSync(join(work, 'reply.json'), JSON.stringify({ kind: 'auto_reply', hasKey: true, account_id: 'a', accounts: ['a'], enable: true }))
  assert.match(run('plan-schedule.mjs', ['reply.json']).stdout, /"auto_reply_enabled":true/)

  const posts = JSON.parse(readFileSync(join(work, 'posts.json'), 'utf8'))
  writeFileSync(join(work, 'week.json'), JSON.stringify({ week_end: '2026-12-10', posts, queued: 6, posts_per_day: 1 }))
  const w = run('weekly-report.mjs', ['week.json', '--handle', '@yuan.uxnotes'])
  assert.equal(w.status, 0, w.stderr)
  assert.match(w.stdout, /每篇觀看中位數 3000（前四週 2250，\+33%）/)
})

test('files saved by Windows PowerShell 5 (UTF-16 with a byte order mark) are still readable', () => {
  const json = JSON.stringify(['第一篇貼文，講一件事。', '第二篇貼文，講另一件事。', '第三篇。'])
  writeFileSync(join(work, 'utf16.json'), Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(json, 'utf16le')]))
  writeFileSync(join(work, 'utf8bom.json'), Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(json, 'utf8')]))
  for (const f of ['utf16.json', 'utf8bom.json']) {
    const r = run('voice-stats.mjs', [f, '--json'])
    assert.equal(r.status, 0, r.stderr)
    assert.equal(JSON.parse(r.stdout).sample.posts, 3, f)
  }
})

test('the scripts need nothing outside the skill folder and make no network request', () => {
  const files = ['voice-stats.mjs', 'make-calendar.mjs', 'lint-post.mjs', 'plan-schedule.mjs', 'weekly-report.mjs', '_args.mjs', 'lib/text.mjs', 'lib/voice.mjs', 'lib/calendar.mjs', 'lib/lint.mjs', 'lib/guard.mjs', 'lib/plan.mjs', 'lib/report.mjs']
  for (const f of files) {
    const src = readFileSync(join(skill, 'scripts', f), 'utf8')
    for (const m of src.matchAll(/from '([^']+)'/g)) {
      assert.ok(m[1].startsWith('node:') || m[1].startsWith('./'), `${f} imports ${m[1]}`)
    }
    assert.doesNotMatch(src, /\bfetch\(|https?\.request|node:net|node:http/, `${f} touches the network`)
  }
})
