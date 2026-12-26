#!/usr/bin/env node
// The Muse paste-in prompts are the ChatGPT blocks plus one Muse-specific section.
// Edit chatgpt-instructions*.md, then run: node prompts/build-muse.mjs
// Add --check to compare with the files on disk instead of writing.

import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const HERE = dirname(fileURLToPath(import.meta.url))
const read = (f) => readFileSync(join(HERE, f), 'utf8').replace(/\r\n/g, '\n')

function block(file, start, end) {
  const t = read(file)
  const i = t.indexOf(`\n${start}\n`)
  const j = t.indexOf(`\n${end}\n`)
  if (i < 0 || j < 0 || j < i) throw new Error(`markers not found in ${file}`)
  return t.slice(i + start.length + 2, j).trim()
}

const zhExtra = `

【跟 Muse 內建功能的分工】
你（Muse）自己也有 Threads 的功能時，照這個分工：要排程、進審核佇列、自動回覆、雲端海巡、看多個帳號的成效，一律用 MindThread 的工具。我明講「用 Muse 自己發」的時候才用你內建的發文功能。不管用哪一邊，發之前都要我看過全文。`

const enExtra = `

[Working alongside Muse's own features]
When you (Muse) also have Threads features of your own, split the work this way: scheduling, the review queue, auto-replies, cloud patrol and results across several accounts always go through the MindThread tools. Use your built-in publishing only when I say "publish with Muse itself". Either way I see the full text before anything goes out.`

const zh = `# Threads Autopilot：Muse 貼上版

狀態：測試中。Muse 的自訂連接器流程還在驗證，步驟可能會改，最新做法以 https://mindthread.tw/developers 為準。

Muse 自己能做的事以 Meta 的說明為準。接上 MindThread 之後多的是：排程發文、審核佇列、自動回覆、雲端海巡、多帳號，而且在伺服器上 24 小時跑，不用開著 Muse。

## 兩步設定

1. 接上 MindThread。在 Muse 對話裡說：

   \`\`\`
   幫我建一個自訂連接器，連到 https://mindthread.tw/api/mcp ，用 OAuth 登入。先只給讀取權限，然後列出我的 Threads 帳號。
   \`\`\`

   照 Muse 的畫面登入你的 MindThread 帳號。同意頁預設只給讀取。要讓 Muse 幫你排程，在同意頁勾選允許寫入。還沒有 MindThread 帳號，先到 https://mindthread.tw 註冊（14 天試用，不用信用卡）並連結 Threads。

2. 把下面「從這裡開始複製」到「複製到這裡」之間的文字貼給 Muse，請它記成固定指示。

沒有接上 MindThread 時，學語氣、日曆、寫文照樣能用。

---

從這裡開始複製

${block('chatgpt-instructions.md', '從這裡開始複製', '複製到這裡')}${zhExtra}

複製到這裡
`

const en = `# Threads Autopilot: paste-in version for Muse

Status: in testing. The custom connector flow in Muse is still being verified and the steps may change. The current steps are at https://mindthread.tw/developers

What Muse can do on its own is described by Meta. Connecting MindThread adds scheduled posts, a review queue, auto-replies, cloud patrol and several accounts, all running on a server around the clock with Muse closed.

## Two steps

1. Connect MindThread. Say this to Muse:

   \`\`\`
   Create a custom connector to https://mindthread.tw/api/mcp and sign in with OAuth. Start with read-only access, then list my Threads accounts.
   \`\`\`

   Follow Muse's screens and sign in with your MindThread account. The consent page grants read access by default. To let Muse schedule for you, tick the option that allows writes. No MindThread account yet? Sign up at https://mindthread.tw first (14-day trial, no credit card) and connect Threads.

2. Paste the text between "COPY FROM HERE" and "COPY TO HERE" to Muse and ask it to keep it as standing instructions.

Without MindThread connected, voice learning, calendars and drafting still work.

---

COPY FROM HERE

${block('chatgpt-instructions.en.md', 'COPY FROM HERE', 'COPY TO HERE')}${enExtra}

COPY TO HERE
`

const files = { 'muse-instructions.md': zh, 'muse-instructions.en.md': en }
const check = process.argv.includes('--check')
let drift = 0
for (const [name, content] of Object.entries(files)) {
  if (check) {
    if (read(name) !== content) { console.log(`out of date: prompts/${name}`); drift++ }
  } else {
    writeFileSync(join(HERE, name), content)
    console.log(`wrote prompts/${name}`)
  }
}
if (check) { console.log(drift ? `${drift} file(s) out of date` : 'Muse prompts are up to date'); process.exit(drift ? 1 : 0) }
