# Changelog

## 0.2.0（2026-12-28）

- 一行安裝：`npx skills add ppcvote/threads-autopilot`，Claude Code、Codex、Cursor 都用這行。手動複製的步驟移到 INSTALL。
- Claude Code 外掛：`/plugin install threads-autopilot --marketplace ppcvote/threads-autopilot`，skill 與 MindThread 連線一次裝好。
- Cursor 外掛設定檔（`.cursor-plugin/plugin.json`）。MindThread 連線用金鑰。
- skill 資料夾從 `threads-autopilot/` 搬到 `skills/threads-autopilot/`。之前用手動複製安裝的，更新時改從新位置複製。
- 更正權限說明：伺服器 1.23.0 起，標準金鑰的排程也會先問。

## 0.1.0（2026-12-26）

第一版。

- 六個模式：學語氣、內容日曆、寫文、排程發文、自動回覆與海巡、週報。
- 發文與回覆透過 MindThread MCP 走 Meta 官方 Threads API。預設進審核佇列。
- 五支零依賴的 Node 腳本：語氣統計、日曆、貼文檢查、排程計畫（只印不呼叫）、週報。
- 護欄寫成程式並附測試：每日篇數、間隔、凌晨時段、重複內容、帳號歸屬、海巡上限。
- 排程計畫的每個呼叫都對照 MindThread 線上工具清單的快照（伺服器 1.22.4，50 個工具）。
- 沒有 MindThread 連線時的降級路徑：手動發文清單。
- 安裝：Claude Code、Codex、ChatGPT 貼上版、Muse 貼上版（測試中）。
- 三組虛構帳號示範：個人品牌、小店、專業服務。
