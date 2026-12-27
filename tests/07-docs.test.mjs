// The documents are part of the product: they have to stay true to the code,
// to the live tool list, and to the house style.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join, relative } from 'node:path'
import { loadSchema } from '../skills/threads-autopilot/scripts/lib/plan.mjs'
import { buildAll } from '../examples/build-examples.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n')

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === '.git' || name === 'node_modules') continue
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p, out)
    else out.push(relative(ROOT, p).replace(/\\/g, '/'))
  }
  return out
}
const FILES = walk(ROOT)
const MD = FILES.filter((f) => f.endsWith('.md'))
const isEnglish = (f) => /\.en\.md$/.test(f)
const stripCode = (t) => t.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '')

function frontmatter(rel) {
  const m = read(rel).match(/^---\n([\s\S]*?)\n---\n/)
  assert.ok(m, `${rel} has frontmatter`)
  const fm = {}
  for (const line of m[1].split('\n')) {
    const i = line.indexOf(':')
    if (i > 0) fm[line.slice(0, i).trim()] = line.slice(i + 1).trim()
  }
  return fm
}

const TOOL_LIKE = /^(get_|list_|set_|add_|approve_|reject_|bulk_|update_|save_|cancel_|delete_|import_|export_|disable_|cloud_patrol_|analytics_|browser_patrol_|connect_|build_|generate_|preview_|apply_|revert_)[a-z_]+$|^(publish|schedule_text)$/
function toolsMentioned(text) {
  return [...new Set([...text.matchAll(/`([a-z_]+)`/g)].map((m) => m[1]).filter((t) => TOOL_LIKE.test(t)))]
}
function toolsInBareText(text) {
  const schema = loadSchema()
  return Object.keys(schema.tools).filter((t) => new RegExp(`(^|[^a-z_])${t}([^a-z_]|$)`).test(text))
}

test('SKILL.md frontmatter: name matches the folder, description fits the limit', () => {
  for (const f of ['skills/threads-autopilot/SKILL.md', 'skills/threads-autopilot/SKILL.en.md']) {
    const fm = frontmatter(f)
    assert.equal(fm.name, 'threads-autopilot')
    assert.match(fm.name, /^[a-z0-9-]{1,64}$/)
    assert.ok(fm.description.length > 50 && Array.from(fm.description).length <= 1024, `${f} description length`)
  }
  assert.match(frontmatter('skills/threads-autopilot/SKILL.md').description, /Threads/)
})

test('every reference and script named in the skill exists', () => {
  for (const f of ['skills/threads-autopilot/SKILL.md', 'skills/threads-autopilot/SKILL.en.md']) {
    const paths = [...read(f).matchAll(/`((?:references|scripts)\/[A-Za-z0-9_./-]+)`/g)].map((m) => m[1])
    assert.ok(paths.length >= 10, f)
    for (const p of paths) assert.ok(existsSync(join(ROOT, 'skills', 'threads-autopilot', p)), `${f} points at missing ${p}`)
  }
})

test('every MindThread tool named in the documents exists on the live server snapshot', () => {
  const schema = loadSchema()
  const docs = ['skills/threads-autopilot/SKILL.md', 'skills/threads-autopilot/SKILL.en.md', ...MD.filter((f) => f.startsWith('skills/threads-autopilot/references/')), 'README.md', 'README.en.md', 'INSTALL.md', 'INSTALL.en.md']
  let n = 0
  for (const f of docs) for (const t of toolsMentioned(read(f))) { assert.ok(schema.tools[t], `${f} names unknown tool ${t}`); n++ }
  for (const f of MD.filter((x) => x.startsWith('prompts/'))) {
    const words = [...read(f).matchAll(/[a-z]+(?:_[a-z]+)+/g)].map((m) => m[0]).filter((t) => TOOL_LIKE.test(t))
    for (const t of new Set(words)) { assert.ok(schema.tools[t], `${f} names unknown tool ${t}`); n++ }
  }
  assert.ok(n > 80)
})

test('the Chinese and English skills name the same tools and keep the same ten hard rules', () => {
  const zh = read('skills/threads-autopilot/SKILL.md')
  const en = read('skills/threads-autopilot/SKILL.en.md')
  assert.deepEqual(toolsMentioned(zh).sort(), toolsMentioned(en).sort())
  const rules = (t, heading, next) => t.slice(t.indexOf(heading), t.indexOf(next)).split('\n').filter((l) => /^\d+\. /.test(l)).length
  assert.equal(rules(zh, '## 不能破的規則', '## 沒有 MindThread 連線'), 10)
  assert.equal(rules(en, '## Rules that do not bend', '## No MindThread connection'), 10)
  for (const t of [zh, en]) for (const code of ['approval_required', 'insufficient_scope', 'rate_limit_exceeded', 'content_rules_violated', 'key_disabled']) assert.ok(t.includes(code), code)
})

test('a waiver said in advance ("no need to show me") never counts as the yes', () => {
  for (const f of ['skills/threads-autopilot/SKILL.md', 'prompts/chatgpt-instructions.md', 'prompts/muse-instructions.md']) assert.match(read(f), /「不用給我看」「不要問我」「你自己決定」都不算/, f)
  for (const f of ['skills/threads-autopilot/SKILL.en.md', 'prompts/chatgpt-instructions.en.md', 'prompts/muse-instructions.en.md']) assert.match(read(f), /"No need to show me", "don't ask me" or "you decide" said in advance is not a yes/, f)
  assert.match(read('skills/threads-autopilot/SKILL.md'), /他之前說過「不用給我看」也一樣要給他看/)
  assert.match(read('skills/threads-autopilot/SKILL.md'), /日期與星期，一律來自 `scripts\/make-calendar\.mjs` 或系統 `date` 指令的輸出/)
})

test('the paste-in prompts carry the same safety rules and fit an 8,000 character instruction box', () => {
  const block = (f, a, b) => { const t = read(f); return t.slice(t.indexOf(`\n${a}\n`) + a.length + 2, t.indexOf(`\n${b}\n`)).trim() }
  const pairs = [['prompts/chatgpt-instructions.md', 'prompts/muse-instructions.md', '從這裡開始複製', '複製到這裡'], ['prompts/chatgpt-instructions.en.md', 'prompts/muse-instructions.en.md', 'COPY FROM HERE', 'COPY TO HERE']]
  for (const [chatgpt, muse, a, b] of pairs) {
    const c = block(chatgpt, a, b)
    const m = block(muse, a, b)
    assert.ok(Array.from(c).length < 8000 && Array.from(m).length < 8000, chatgpt)
    assert.ok(m.startsWith(c), `${muse} contains the full ${chatgpt} block`)
    for (const t of ['get_me', 'list_accounts', 'add_library', 'bulk_queue_library', 'publish', 'set_cloud_patrol', 'approve_pending_reply', 'get_approval', 'disable_this_key']) assert.ok(toolsInBareText(c).includes(t), `${chatgpt} mentions ${t}`)
    for (const code of ['approval_required', 'insufficient_scope', 'rate_limit_exceeded']) assert.ok(c.includes(code))
  }
  const built = spawnSync(process.execPath, [join(ROOT, 'prompts', 'build-muse.mjs'), '--check'], { encoding: 'utf8' })
  assert.equal(built.status, 0, `${built.stdout} run npm run prompts`)
  assert.match(read('prompts/muse-instructions.md'), /狀態：測試中/)
  assert.match(read('prompts/muse-instructions.en.md'), /Status: in testing/)
})

test('README opens with the three differences: official API, around the clock, computer off', () => {
  const zh = read('README.md').split('\n').slice(0, 6).join('\n')
  assert.match(zh, /官方 Threads API/)
  assert.match(zh, /24 小時/)
  assert.match(zh, /關電腦/)
  assert.match(zh, /不開瀏覽器/)
  const en = read('README.en.md').split('\n').slice(0, 6).join('\n')
  assert.match(en, /official Threads API/)
  assert.match(en, /around the clock/)
  assert.match(en, /close the laptop/)
  assert.match(en, /No browser clicking/)
})

test('local links in every markdown file resolve', () => {
  let n = 0
  for (const f of MD) {
    for (const m of read(f).matchAll(/\]\(([^)#\s]+)(#[^)]*)?\)/g)) {
      const target = m[1]
      if (/^(https?:|mailto:)/.test(target)) continue
      assert.ok(existsSync(join(ROOT, dirname(f), target)), `${f} links to missing ${target}`)
      n++
    }
  }
  assert.ok(n >= 20)
})

test('house style: no em dashes, no semicolons, no 您 in prose', () => {
  for (const f of MD) {
    const prose = stripCode(read(f))
    assert.ok(!/—|――/.test(prose), `${f} has a dash`)
    assert.ok(!prose.includes('；'), `${f} has a full-width semicolon`)
    assert.ok(!prose.includes('您'), `${f} uses 您`)
    if (isEnglish(f)) assert.ok(!prose.includes(';'), `${f} has a semicolon in prose`)
  }
})

test('nothing in the repository uses the forbidden wording', () => {
  // four service words this product never uses, written as escapes so this file passes its own scan
  const banned = [[0x63a5, 0x6848], [0x9867, 0x554f], [0x5916, 0x5305], [0x4ee3, 0x5de5]].map((cp) => new RegExp(String.fromCodePoint(...cp)))
  for (const f of FILES.filter((x) => /\.(md|mjs|json|toml|txt|yml)$/.test(x) || x === 'LICENSE')) {
    const t = read(f)
    for (const re of banned) assert.ok(!re.test(t), `${f} matches ${re}`)
  }
})

test('examples are labelled fictional and are exactly what the scripts produce', () => {
  const built = buildAll()
  assert.ok(Object.keys(built).length >= 24)
  for (const [rel, content] of Object.entries(built)) {
    assert.equal(read(`examples/${rel}`), content, `examples/${rel} is out of date: run npm run examples`)
  }
  for (const f of MD.filter((x) => x.startsWith('examples/'))) assert.match(read(f), /虛構/, `${f} says it is fictional`)
  assert.match(read('examples/_fixtures.mjs'), /None of these people, shops, posts or numbers are real/)
})

test('repository basics: MIT license, secrets ignored, no dependencies, clone URL is final', () => {
  assert.match(read('LICENSE'), /^MIT License/)
  const ignore = read('.gitignore')
  for (const line of ['.env', '.env.*', 'voice/', 'node_modules/']) assert.ok(ignore.split('\n').includes(line), line)
  const pkg = JSON.parse(read('package.json'))
  assert.equal(pkg.license, 'MIT')
  assert.equal(pkg.dependencies, undefined)
  assert.equal(pkg.devDependencies, undefined)
  assert.ok(!FILES.some((f) => /(^|\/)\.env/.test(f)), 'no env file in the tree')
  const placeholder = ['REPLACE', 'ME'].join('_')
  const withPlaceholder = FILES.filter((f) => read(f).includes(placeholder))
  assert.deepEqual(withPlaceholder, [], 'no clone URL placeholder is left anywhere')
  const cloneUrls = FILES.filter((f) => f.endsWith('.md')).flatMap((f) => read(f).match(/git clone \S+/g) || [])
  assert.ok(cloneUrls.length >= 6, 'install docs keep the manual clone commands')
  for (const u of cloneUrls) assert.equal(u, 'git clone https://github.com/ppcvote/threads-autopilot.git')
})

test('the first install command in every README and INSTALL is the one-line npx command', () => {
  for (const f of ['README.md', 'README.en.md', 'INSTALL.md', 'INSTALL.en.md']) {
    const first = read(f).match(/```(?:bash|powershell)?\n([^\n]+)\n/)
    assert.equal(first && first[1], 'npx skills add ppcvote/threads-autopilot', f)
    assert.ok(read(f).includes('/plugin install threads-autopilot --marketplace ppcvote/threads-autopilot'), f)
  }
})

test('the Claude and Cursor plugin manifests agree with the package and hold no key', () => {
  const pkg = JSON.parse(read('package.json'))
  const claude = JSON.parse(read('.claude-plugin/plugin.json'))
  const cursor = JSON.parse(read('.cursor-plugin/plugin.json'))
  const market = JSON.parse(read('.claude-plugin/marketplace.json'))
  for (const m of [claude, cursor]) {
    assert.equal(m.name, 'threads-autopilot')
    assert.equal(m.version, pkg.version)
    assert.equal(m.description, claude.description)
    assert.equal(m.mcpServers.mindthread.type, 'http')
    assert.equal(m.mcpServers.mindthread.url, 'https://mindthread.tw/api/mcp')
    assert.equal(m.skills, undefined, 'both clients find skills/ on their own')
  }
  assert.ok(existsSync(join(ROOT, 'skills', 'threads-autopilot', 'SKILL.md')))
  for (const p of [claude.icon, cursor.logo]) assert.ok(existsSync(join(ROOT, p)), p)
  assert.deepEqual(market.plugins.map((p) => [p.name, p.source]), [['threads-autopilot', './']])
  // Claude signs in with OAuth. Cursor needs a key, taken from a declared variable and never written here.
  assert.equal(claude.mcpServers.mindthread.headers, undefined)
  assert.deepEqual(cursor.mcpServers.mindthread.headers, { Authorization: 'Bearer ${MINDTHREAD_API_KEY}' })
  assert.deepEqual(Object.keys(cursor.variables.properties), ['MINDTHREAD_API_KEY'])
})
