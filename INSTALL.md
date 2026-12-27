# 安裝

[English](INSTALL.en.md)

分兩件事：裝 skill（教 AI 怎麼做），接 MindThread（讓它真的能排程與發文）。只做第一件也能用學語氣、日曆、寫文。

需要：Node.js 18.17 以上（Claude Code、Codex、Cursor 跑檢查腳本用）。用 `npx skills add` 安裝要 22.20 以上。不用安裝任何套件。

## 第一件事：裝 skill

### Claude Code、Codex、Cursor：一行

```bash
npx skills add ppcvote/threads-autopilot
```

- 預設裝在目前的專案。加 `-g` 就每個專案都能用。
- 只想裝給其中一個：加 `-a claude-code`、`-a codex` 或 `-a cursor`。
- 這一行用的是開源的 [skills](https://www.npmjs.com/package/skills) 工具，需要 Node.js 22.20 以上，macOS、Linux、Windows 都一樣。它會送出匿名的安裝統計，不想送就先設環境變數 `DISABLE_TELEMETRY=1`。

裝好後開一個新的對話，說「學我的 Threads 語氣」，它就會用這個 skill。

### Claude Code：改裝外掛

外掛把 skill 與 MindThread 連線一次裝好。需要 Claude Code 2.1.275 以上，在 Claude Code 裡輸入：

```
/plugin install threads-autopilot --marketplace ppcvote/threads-autopilot
```

然後輸入 `/mcp`，選 mindthread 登入。裝了外掛就不用再跑上面那行，也不用再跑 `claude mcp add`。

### 不用 npx：手動複製

Claude Code，macOS、Linux：

```bash
git clone https://github.com/ppcvote/threads-autopilot.git
mkdir -p ~/.claude/skills
cp -r threads-autopilot/skills/threads-autopilot ~/.claude/skills/
```

Claude Code，Windows PowerShell：

```powershell
git clone https://github.com/ppcvote/threads-autopilot.git
New-Item -ItemType Directory -Force "$env:USERPROFILE\.claude\skills" | Out-Null
Copy-Item -Recurse ".\threads-autopilot\skills\threads-autopilot" "$env:USERPROFILE\.claude\skills\threads-autopilot"
```

Codex 把上面的 `.claude` 換成 `.codex`。只想裝在一個專案裡，就複製到那個專案的 `.claude/skills/`。

### ChatGPT

打開 [prompts/chatgpt-instructions.md](prompts/chatgpt-instructions.md)，把標示的那一段貼進專案指示或自訂 GPT 的指示欄。
這一版沒有本機檢查腳本，規則寫在指示裡，由 ChatGPT 自己逐項檢查。

### Muse（測試中）

打開 [prompts/muse-instructions.md](prompts/muse-instructions.md)，照裡面的兩步做。
Muse 的自訂連接器流程還在驗證，步驟可能會改。

## 第二件事：接上 MindThread

先到 https://mindthread.tw 註冊並連結你的 Threads 帳號。註冊就有 14 天試用，不用信用卡。

### Claude Code

用登入的方式（建議，不用處理金鑰）：

```bash
claude mcp add --transport http mindthread https://mindthread.tw/api/mcp
```

然後在 Claude Code 裡輸入 `/mcp`，選 mindthread 登入。同意頁可以選要給多少權限。

用金鑰的方式（到 mindthread.tw 的 設定 → API 金鑰 建一把）：

```bash
claude mcp add --transport http mindthread https://mindthread.tw/api/mcp --header "Authorization: Bearer mt_test_你的金鑰"
```

第一次建議用測試金鑰（`mt_test_` 開頭）：帳號與設定讀的是真資料，歷史貼文成效回的是示範資料（學語氣請先自己貼貼文），寫入只模擬，不會發到 Threads。確定流程沒問題再換正式金鑰。

### Codex

在 `~/.codex/config.toml` 加上：

```toml
[mcp_servers.mindthread]
command = "npx"
args = ["-y", "mindthread-mcp"]
env = { MINDTHREAD_API_KEY = "mt_test_你的金鑰" }
```

### Cursor

在 `~/.cursor/mcp.json` 加上：

```json
{
  "mcpServers": {
    "mindthread": {
      "url": "https://mindthread.tw/api/mcp",
      "headers": { "Authorization": "Bearer mt_test_你的金鑰" }
    }
  }
}
```

Cursor 目前只能用金鑰接，還不能用登入的方式。

### ChatGPT

你的方案有自訂連接器時：設定裡的連接器，新增自訂連接器，網址填 `https://mindthread.tw/api/mcp`，用 MindThread 帳號登入。
沒有自訂連接器時，排程會改成給你手動發文清單。

### Muse（測試中）

見 [prompts/muse-instructions.md](prompts/muse-instructions.md)。

### 其他支援 MCP 的工具

- 遠端：`https://mindthread.tw/api/mcp`，標頭 `Authorization: Bearer <金鑰>`。
- 本機：指令 `npx`，參數 `-y mindthread-mcp`，環境變數 `MINDTHREAD_API_KEY`。

## 金鑰權限怎麼設

在 mindthread.tw 的 設定 → API 金鑰，每項權限可以選「允許、先問我、拒絕」。

| 你想要 | 選哪個預設 | 效果 |
|---|---|---|
| 先演練，什麼都不會真的發 | 測試金鑰 | 寫入只模擬 |
| 排程、立刻發、送回覆都先問我 | 標準（正式金鑰預設） | 每一次你都會收到確認連結 |
| AI 可以自己排程，立刻發與送回覆要問我 | 標準，再把排程那一項改成允許 | 排在 30 分鐘以後的貼文不用問 |

排程也先問，是伺服器 1.23.0 起新建金鑰與新連線的預設。更早建的標準金鑰照舊，排程不會問。

不管選哪個，這個 skill 預設都把貼文先放進審核佇列。

## 確認裝好了

對 AI 說：

```
用 Threads Autopilot 乾跑一次：列出我的帳號，學我的語氣，排 14 天，寫第一篇，印出排程計畫但不要真的排。
```

你應該看到它先講現在做哪個模式，列出會呼叫的工具與參數，最後停在計畫，不寫入任何東西。
還沒接 MindThread 時，它應該直接說沒有連線、不會編一份帳號清單，然後請你貼 10 到 30 篇自己的貼文，從學語氣開始。排程那一步會改成手動發文清單。

想確認 skill 的工具清單跟 MindThread 線上一致（不需要金鑰）：

```bash
git clone https://github.com/ppcvote/threads-autopilot.git
cd threads-autopilot
npm run check-live
```

## 更新與移除

- 更新：用 npx 裝的跑 `npx skills update threads-autopilot`。外掛跑 `claude plugin update threads-autopilot@mindthread`。手動複製的在 clone 下來的資料夾 `git pull`，刪掉舊的 skill 資料夾，再複製一次。你的語氣檔、日曆、週報放在工作目錄的 `voice/`、`calendar/`、`reports/`，不在 skill 資料夾裡，不會被刪掉。
- 移除：用 npx 裝的跑 `npx skills remove threads-autopilot`，全域安裝的加 `-g`。外掛跑 `claude plugin uninstall threads-autopilot@mindthread`。手動複製的刪掉 `~/.claude/skills/threads-autopilot`（或 `~/.codex/skills/threads-autopilot`）。自己在 Claude Code 加過連線的，再執行 `claude mcp remove mindthread`。在 Cursor 或 Codex 加的連線，到它的設定檔刪掉 mindthread 那一段。
- 撤銷授權：到 mindthread.tw 的設定頁撤銷金鑰或連線。

## 常見問題

- AI 說找不到 MindThread 的工具：連線沒接上。Claude Code 輸入 `/mcp` 看狀態。
- 回 `approval_required`：正常。你把那項權限設成先問我，打開 AI 給你的連結按確認就會執行。
- 回 `insufficient_scope`：那項權限是拒絕。到 設定 → API 金鑰 改，不用建新金鑰。
- 回 `rate_limit_exceeded`：今天的呼叫次數用完了，訊息裡有重設時間。免費與試用每把金鑰每天 50 次。
- 檢查腳本跑不起來：確認 `node --version` 是 18.17 以上。
