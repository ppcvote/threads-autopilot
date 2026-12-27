#!/usr/bin/env node
// Fetches the live MindThread MCP tool list (no key needed) and writes a compact
// snapshot to tools-schema.json. The plan builder and the tests validate every
// planned call against this snapshot, so a renamed tool or parameter fails loudly.
//
//   node refresh-tools-schema.mjs            rewrite the snapshot
//   node refresh-tools-schema.mjs --check    compare live tools with the snapshot, exit 1 on drift
//   node refresh-tools-schema.mjs --from f   build the snapshot from a saved tools/list response

import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = join(HERE, 'tools-schema.json')
const ENDPOINT = process.env.MINDTHREAD_MCP_URL || 'https://mindthread.tw/api/mcp'

function parseRpc(text) {
  const body = text.includes('\ndata:') || text.startsWith('data:')
    ? text.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5)).join('')
    : text
  return JSON.parse(body)
}

async function rpc(method, params) {
  const res = await fetch(`${ENDPOINT}?toolset=full`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })
  if (!res.ok) throw new Error(`${method} answered HTTP ${res.status}`)
  return parseRpc(await res.text())
}

export function compact(toolsListResult, serverInfo) {
  const tools = {}
  for (const t of toolsListResult.tools) {
    const props = {}
    for (const [k, v] of Object.entries(t.inputSchema?.properties || {})) {
      props[k] = { type: v.type }
      if (v.enum) props[k].enum = v.enum
      if (v.maxItems) props[k].maxItems = v.maxItems
      if (v.minimum !== undefined) props[k].minimum = v.minimum
      if (v.maximum !== undefined) props[k].maximum = v.maximum
      if (v.items?.type) props[k].items = v.items.type
    }
    tools[t.name] = {
      scope: t._meta?.['mindthread.tw/scope'] ?? null,
      read_only: t.annotations?.readOnlyHint === true,
      required: t.inputSchema?.required || [],
      properties: props,
    }
  }
  return {
    source: `${ENDPOINT}?toolset=full tools/list (no key)`,
    server: serverInfo || null,
    tool_count: Object.keys(tools).length,
    tools,
  }
}

async function main() {
  const args = process.argv.slice(2)
  let snapshot
  if (args.includes('--from')) {
    const file = args[args.indexOf('--from') + 1]
    snapshot = compact(parseRpc(readFileSync(file, 'utf8')).result, null)
  } else {
    const init = await rpc('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'threads-autopilot-schema-check', version: '0.1.0' },
    })
    const list = await rpc('tools/list', {})
    snapshot = compact(list.result, init.result?.serverInfo)
  }

  if (args.includes('--check')) {
    const saved = JSON.parse(readFileSync(OUT, 'utf8'))
    const drift = []
    for (const [name, tool] of Object.entries(saved.tools)) {
      const live = snapshot.tools[name]
      if (!live) { drift.push(`missing tool: ${name}`); continue }
      for (const r of tool.required) if (!live.required.includes(r)) drift.push(`${name}: required "${r}" no longer required`)
      for (const r of live.required) if (!tool.required.includes(r)) drift.push(`${name}: new required "${r}"`)
      for (const p of Object.keys(tool.properties)) if (!live.properties[p]) drift.push(`${name}: parameter "${p}" removed`)
      if (tool.scope !== live.scope) drift.push(`${name}: scope ${tool.scope} -> ${live.scope}`)
    }
    const added = Object.keys(snapshot.tools).filter((n) => !saved.tools[n])
    console.log(`live server: ${snapshot.server ? snapshot.server.name + ' ' + snapshot.server.version : 'unknown'}`)
    console.log(`snapshot tools: ${saved.tool_count}, live tools: ${snapshot.tool_count}`)
    if (added.length) console.log(`new tools on the server (not used by the skill yet): ${added.join(', ')}`)
    if (drift.length) {
      console.log('DRIFT:')
      for (const d of drift) console.log(`  - ${d}`)
      process.exit(1)
    }
    console.log('OK: every tool and parameter the snapshot knows still exists on the live server.')
    return
  }

  snapshot.fetched_at = new Date().toISOString().slice(0, 10)
  writeFileSync(OUT, JSON.stringify(snapshot, null, 2) + '\n')
  console.log(`wrote ${OUT} (${snapshot.tool_count} tools)`)
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e) => { console.error(e.message); process.exit(2) })
}
