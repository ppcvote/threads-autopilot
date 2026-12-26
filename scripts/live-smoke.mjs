#!/usr/bin/env node
// Live smoke test against the MindThread MCP server with a TEST key only.
//
//   node scripts/live-smoke.mjs --key-file <path> [--account <account_id>] [--yes]
//
// What it does, in order, and what each step would write:
//   reads   get_me, list_accounts, get_account_settings, get_cloud_patrol, list_library, list_schedules, get_brand_doc
//   writes  add_library (1 draft), publish (1 post scheduled 2 hours ahead), save_brand_doc (doc_id smoke_test),
//           set_cloud_patrol (enabled:false, review on), update_account_settings (dry_run:true)
//   cleanup delete_library_item, cancel_schedule, then reads everything back to confirm nothing of ours is left
//
// Safety:
//   - The key is read from a file into a variable. It is never printed and never passed on the command line.
//   - Anything that does not start with mt_test_ is refused before a single request is sent.
//   - get_me has to say the key is a test key, and every write has to come back with test_mode:true.
//     If one does not, the script stops at once and prints what to undo by hand.
//   - Before every call it prints what the call would write. Without --yes it waits for "y" on each write.
//   - Requests to the same host are at least 1.1 seconds apart.
//
// A test key reads live data and only simulates writes (mindthread.tw/llms.txt). It never publishes to Threads.

import { readFileSync } from 'node:fs'
import { createInterface } from 'node:readline/promises'

const ENDPOINT = process.env.MINDTHREAD_MCP_URL || 'https://mindthread.tw/api/mcp'
const GAP_MS = 1100
const args = process.argv.slice(2)
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined }
const AUTO_YES = args.includes('--yes')

function fail(msg, code = 1) { console.error(`STOP: ${msg}`); process.exit(code) }

const keyFile = opt('--key-file')
if (!keyFile) fail('pass --key-file <path to a file that holds a mt_test_ key>', 2)
let KEY
try { KEY = readFileSync(keyFile, 'utf8').trim() } catch { fail('could not read the key file', 2) }
if (!KEY.startsWith('mt_test_')) fail('this script only runs with a test key (mt_test_...). Nothing was sent.', 2)
if (/\s/.test(KEY)) fail('the key file holds more than one token. Nothing was sent.', 2)

let last = 0
let rpcId = 0
async function rpc(method, params) {
  const wait = last + GAP_MS - Date.now()
  if (wait > 0) await new Promise((r) => setTimeout(r, wait))
  last = Date.now()
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      authorization: `Bearer ${KEY}`,
      'user-agent': 'threads-autopilot-live-smoke/0.1',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++rpcId, method, params }),
  })
  const text = await res.text()
  const body = text.includes('data:') ? text.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5)).join('') : text
  let json
  try { json = JSON.parse(body) } catch { fail(`${method}: HTTP ${res.status}, answer was not JSON`) }
  return json
}

async function tool(name, input) {
  const j = await rpc('tools/call', { name, arguments: input })
  if (j.error) return { isError: true, error: j.error }
  const r = j.result || {}
  const sc = r.structuredContent ?? (() => { try { return JSON.parse(r.content?.[0]?.text || 'null') } catch { return null } })()
  return { isError: r.isError === true, data: sc }
}

const created = { library: [], schedules: [], brandDoc: null, patrolBefore: null }
const failed = []
const undoList = () => [
  ...created.library.map((id) => `delete_library_item ${id}`),
  ...created.schedules.map((id) => `cancel_schedule ${id}`),
  created.brandDoc ? `brand doc ${created.brandDoc} (sandbox) has a smoke version` : null,
].filter(Boolean)

let rl
async function confirm(question) {
  if (AUTO_YES) return true
  rl ||= createInterface({ input: process.stdin, output: process.stdout })
  const a = (await rl.question(`${question} [y/N] `)).trim().toLowerCase()
  return a === 'y' || a === 'yes'
}

async function read(name, input) {
  console.log(`\nread  ${name} ${JSON.stringify(input)}  (writes nothing)`)
  const r = await tool(name, input)
  if (r.isError) {
    console.log(`  error: ${JSON.stringify(r.data?.error?.code || r.error || r.data)}`)
    if (name !== 'get_brand_doc') failed.push(`${name}: read failed`)
  }
  else console.log(`  ok, test_mode=${r.data?.test_mode}`)
  return r
}

async function write(name, input, what) {
  console.log(`\nwrite ${name}`)
  console.log(`  would write: ${what}`)
  console.log(`  arguments: ${JSON.stringify(input)}`)
  if (!(await confirm('  send it?'))) { console.log('  skipped'); failed.push(`${name}: skipped`); return null }
  const r = await tool(name, input)
  if (r.isError) {
    const code = r.data?.error?.code || r.error?.message || 'unknown'
    // a simulated draft was never stored, so deleting it is expected to find nothing
    const expected = name === 'delete_library_item' && code === 'item_not_found'
    console.log(`  ${expected ? 'expected for a simulated id' : 'error'}: ${JSON.stringify(code)}`)
    if (!expected) failed.push(`${name}: ${code}`)
    return r
  }
  if (r.data?.test_mode !== true) {
    console.error('  the answer does not say test_mode:true. Treating this as a live write and stopping.')
    console.error(`  undo by hand: ${JSON.stringify([...undoList(), `${name} ${JSON.stringify(r.data?.data || {}).slice(0, 200)}`])}`)
    process.exit(3)
  }
  console.log(`  ok, test_mode=true, persisted=${r.data?.persisted}`)
  return r
}

async function main() {
  const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'threads-autopilot-live-smoke', version: '0.1.0' } })
  console.log(`server: ${JSON.stringify(init.result?.serverInfo || null)}`)

  const me = await read('get_me', {})
  const kind = me.data?.data?.key?.kind
  if (kind !== 'test') fail(`get_me says the key kind is ${JSON.stringify(kind)}, not "test". Nothing was written.`)

  const accounts = await read('list_accounts', {})
  const list = accounts.data?.data?.accounts || accounts.data?.data || []
  const accountId = opt('--account') || (Array.isArray(list) && list[0] ? (list[0].id || list[0].account_id) : null)
  if (!accountId) fail('no account to test with. Connect one on mindthread.tw or pass --account.')
  if (Array.isArray(list) && list.length && !list.some((a) => (a.id || a.account_id) === accountId)) fail('--account is not one of this key\'s accounts.')
  console.log(`account: ...${String(accountId).slice(-4)}`)

  await read('get_account_settings', { account_id: accountId })
  const patrol = await read('get_cloud_patrol', { account_id: accountId })
  created.patrolBefore = patrol.data?.data || null
  const brandBefore = await read('get_brand_doc', { doc_id: 'smoke_test' })

  const stamp = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)
  const text = `threads-autopilot smoke test ${stamp}. Not a real post.`

  const lib = await write('add_library', { account_id: accountId, status: 'draft', items: [{ text }] }, '1 draft in the MindThread library of this account (simulated for a test key)')
  for (const id of lib?.data?.data?.ids || []) created.library.push(id)

  const at = new Date(Date.now() + 2 * 3600 * 1000).toISOString()
  const pub = await write('publish', { account_id: accountId, text, publish_at: at, idempotency_key: `smoke-${stamp}` }, `1 post scheduled for ${at} (simulated for a test key, nothing goes to Threads)`)
  const postId = pub?.data?.data?.post?.id
  if (postId) created.schedules.push(postId)

  const baseVersion = brandBefore.data?.data?.version ?? 0
  const doc = await write('save_brand_doc', { doc_id: 'smoke_test', title: 'smoke test', content: text, base_version: baseVersion }, 'a new version of brand doc "smoke_test" (a test key writes to the sandbox copy, never to the live brand docs)')
  if (doc && !doc.isError) created.brandDoc = 'smoke_test'

  await write('set_cloud_patrol', { account_id: accountId, enabled: false, review_before_reply: true, only_main_posts: true, daily_cap: 1, keywords: ['threads-autopilot-smoke'] }, 'cloud patrol settings with the switch off and review on (simulated for a test key)')

  await write('update_account_settings', { account_id: accountId, dry_run: true, schedule_times: '12:30,21:00', reason: 'threads-autopilot smoke test' }, 'nothing: dry_run:true only previews the change')

  console.log('\ncleanup')
  for (const id of created.library) await write('delete_library_item', { id }, `remove library item ${id}`)
  for (const id of created.schedules) await write('cancel_schedule', { id }, `cancel scheduled post ${id}`)

  console.log('\nread back')
  const libAfter = await read('list_library', { account_id: accountId, status: 'draft', limit: 50 })
  const schedAfter = await read('list_schedules', { account_id: accountId })
  const patrolAfter = await read('get_cloud_patrol', { account_id: accountId })
  const leftovers = []
  if (JSON.stringify(libAfter.data || {}).includes(text)) leftovers.push('library still shows the smoke draft')
  if (JSON.stringify(schedAfter.data || {}).includes(text)) leftovers.push('schedules still show the smoke post')
  if (JSON.stringify(patrolAfter.data?.data?.keywords || []).includes('threads-autopilot-smoke')) leftovers.push('live patrol settings now carry the smoke keyword')
  if (created.brandDoc) console.log('note: the sandbox brand doc "smoke_test" keeps its versions (there is no delete tool). Live brand docs were not touched.')
  if (leftovers.length) { console.error(`LEFTOVERS: ${leftovers.join('; ')}`); process.exit(4) }
  if (failed.length) {
    console.error(`FAILED: ${failed.join('; ')}`)
    process.exitCode = 5
  } else console.log('\nOK: every write was simulated and nothing of ours is left in the live lists.')
  rl?.close()
}

main().catch((e) => { console.error(`STOP: ${e.message}`); console.error(`undo by hand: ${JSON.stringify(undoList())}`); process.exit(1) })
