# MindThread 工具與權限

MindThread 的 MCP 伺服器網址是 `https://mindthread.tw/api/mcp`，走 Meta 官方 Threads API。
這份對照表依 2026-12-10 的線上工具清單（伺服器 1.22.4）。`scripts/tools-schema.json` 是同一天的快照，`node scripts/refresh-tools-schema.mjs --check` 可以跟線上比對。
伺服器才是準的：工具清單與這份文件不一致時，以 `tools/list` 為準。

不帶金鑰也能呼叫 `tools/list`、`get_playbook`、`list_formulas`，可以先看看有什麼。

## 這個 skill 用到的工具

| 用途 | 工具 | 權限 | 會寫入嗎 |
|---|---|---|---|
| 方案、金鑰種類、每項權限的狀態 | `get_me` | 不需要 | 否 |
| 列出已連結的 Threads 帳號 | `list_accounts` | read | 否 |
| 表現最好的貼文與每篇數字（最多 50 篇） | `get_top_posts` | read | 否 |
| 帳號整體成效、表現較好的時段 | `analytics_insights` | read | 否 |
| 人設、發文時段、內容規則、護欄版本 | `get_account_settings` | read | 否 |
| 品牌素材摘要 | `get_material` | read | 否 |
| 讀已存的文件（語氣檔、日曆） | `get_brand_doc` | read | 否 |
| 存文件，保留 20 版 | `save_brand_doc` | content:write | 是，只存文件 |
| 改人設、發文時段、內容規則、自動回覆開關 | `update_account_settings` | content:write。放寬護欄要 accounts:guardrails | 是 |
| 放進文案庫 | `add_library` | 草稿是 content:write。直接進佇列是 content:schedule | 是 |
| 核准一篇草稿進佇列 | `approve_library_item` | content:schedule | 是 |
| 一次核准最多 50 篇 | `bulk_queue_library` | content:schedule | 是 |
| 看佇列、草稿、已發 | `list_library` | read | 否 |
| 改文字、封存、調順序 | `update_library_item` | content:write | 是 |
| 精確時間排程或立刻發 | `publish` | 30 分鐘以後是 content:schedule。30 分鐘內或立刻發是 content:publish_now | 是 |
| 排一篇純文字 | `schedule_text` | content:schedule | 是 |
| 看排程 | `list_schedules` | read | 否 |
| 取消一篇排程 | `cancel_schedule` | content:schedule | 是 |
| 讀雲端海巡設定 | `get_cloud_patrol` | read | 否 |
| 設定雲端海巡 | `set_cloud_patrol` | content:write。結果是開啟時要 patrol:cloud_enable | 是 |
| 待審的回覆草稿 | `list_pending_replies` | read | 否 |
| 核准並送出一則回覆 | `approve_pending_reply` | patrol:reply_send | 是，對外發送 |
| 退回一則回覆 | `reject_pending_reply` | content:write | 是 |
| 海巡回覆的成效與紀錄 | `cloud_patrol_stats`、`cloud_patrol_log` | read | 否 |
| 事件：發文成功、失敗、授權快到期 | `list_events` | read | 否 |
| 查一筆等你確認的請求 | `get_approval` | 不需要 | 否 |
| 永久停用這把金鑰 | `disable_this_key` | 不需要 | 是，不能復原 |

不用的工具：瀏覽器海巡那一組（`list_browser_patrol`、`browser_patrol_command`、`browser_patrol_stats`）。那不走官方 API。

## 權限有三種狀態

每把金鑰的每項權限是「允許」「先問我」「拒絕」其中一種，在 mindthread.tw 的 設定 → API 金鑰 設定。`get_me` 的 `data.key.scopes` 看得到。

| 狀態 | 伺服器怎麼回 | 你要怎麼做 |
|---|---|---|
| 允許 | 直接執行 | 照常 |
| 先問我 | `approval_required`，附 `approval.human_url` | 把連結原樣交給使用者。每 15 秒用 `get_approval` 查一次。伺服器在他確認後自己執行，不要重送 |
| 拒絕 | `insufficient_scope`，附 `fix` | 停下來，把 `fix` 的內容告訴使用者。不重試 |

金鑰預設組合：
- 標準（正式金鑰預設）：排程、立刻發、送出回覆、開海巡、瀏覽器指令、連結帳號、放寬護欄都是先問我，其他允許。取消排程不用問。
- 伺服器 1.23.0 以前建的標準金鑰與連線照舊，排在 30 分鐘以後的貼文不會問。以 `get_me` 的 `data.key.scopes` 為準，不要用預設組合的名字猜。
- 保守：1.23.0 起跟標準一樣。
- 測試金鑰（`mt_test_` 開頭）：帳號與設定讀的是真資料，`get_top_posts` 回示範資料（`data_source:"mock"`），寫入只模擬，回應帶 `test_mode:true`，不會發到 Threads。

用登入連線（OAuth）時，開啟雲端海巡永遠不給。這個開關只有使用者自己在網站上能開。

## 請求檔格式（給 `scripts/plan-schedule.mjs`）

排程：

```json
{
  "kind": "schedule",
  "hasKey": true,
  "mode": "review",
  "account_id": "從 list_accounts 拿到的 id",
  "accounts": ["list_accounts 回來的所有 id"],
  "drafts": [
    { "text": "貼文全文", "publish_at": "2026-12-11T21:00:00+08:00" }
  ],
  "times": ["21:00", "22:00"],
  "currentScheduleTimes": "09:00,12:30",
  "key": { "kind": "live", "scopes": { "content:schedule": "allow" } },
  "quota": { "remaining_today": 42, "daily_limit": 50 },
  "facts": ["做設計 8 年"],
  "banned": ["禁用詞"],
  "existing": [{ "account_id": "同上", "publish_at": "已經排好的貼文時間" }],
  "confirm": { "over_default": false, "night": false },
  "dryRun": true
}
```

- `mode`：`review` 是審核佇列（預設），`direct` 是直接排程。
- `hasKey`：沒有 MindThread 連線時填 `false`，腳本會產出手動發文清單。
- `key`：照抄 `get_me` 回來的 `data.key`。腳本會標出哪一步會先問使用者、哪一步會被拒絕。
- `quota`：照抄 `get_me` 回來的 `data.api`（`remaining_today`、`daily_limit`）。今天剩的次數不夠做完整批時，腳本整批擋下，不會只排到一半。
- `existing`：`list_schedules` 讀到的已排貼文，讓護欄算每天篇數與間隔。
- `confirm`：使用者當輪明講同意後才設成 `true`。

海巡：`"kind": "patrol"`，加上 `keywords`、`daily_cap`、`review_before_reply`、`plan`（`get_me` 的方案）、`connection`（`oauth` 或 `key`）。
自動回覆：`"kind": "auto_reply"`，加上 `enable`。
立刻發：`"kind": "publish_now"`，加上 `text` 與 `confirmedThisTurn`。

腳本的結束代碼：0 是可以執行，1 是被擋下，3 是要使用者先確認。

## 兩種排程方式的差別

| | 審核佇列（預設） | 直接排程 |
|---|---|---|
| 工具 | `add_library` 帶 `status:"draft"`，之後 `bulk_queue_library` | `publish` 帶 `publish_at` |
| 誰按下最後一步 | 使用者（在網站按排入隊伍，或回 AI 全部核准） | AI（使用者確認計畫後） |
| 發出時間 | 照帳號的發文時段依序發，一個時段一篇 | 每篇指定的確切時間 |
| 需要的權限 | content:write，核准時 content:schedule | content:schedule |
| 適合 | 每篇都想再看一眼、行業有法規 | 時間不能錯的貼文、已經審過的整批內容 |

## 錯誤處理

錯誤在 MCP 裡是 `isError:true` 的工具結果，細節在 `structuredContent.error`。先讀 `code`。

永久性的錯誤，不重試：

| code | 意思 | 跟使用者說什麼 |
|---|---|---|
| `insufficient_scope` | 這項權限是拒絕 | 到 設定 → API 金鑰 改這把金鑰的權限。照 `fix` 的說明 |
| `account_unavailable` | 帳號被平台擋、授權失效、或沒有發文權限 | 照 `message`。多半是到網站重新連結帳號 |
| `account_paused` | 使用者自己把帳號暫停了 | 到網站恢復帳號 |
| `plan_frozen` | 方案凍結中 | 解凍後才能發與排 |
| `content_rules_violated` | 文字違反帳號的內容規則 | 照 `violations` 改稿再試，這算新的一次，不是重試 |
| `key_disabled` | 金鑰已停用 | 到網站建一把新的 |
| `publish_result_unknown` | 這篇可能已經在 Threads 上 | 請他先看 Threads。不要重排 |
| `approval_denied`、`approval_already_executed` | 他拒絕過，或已經執行過 | 不重送。已執行的讀 `error.approval.result` |
| `schedule_too_dense` | 同一個帳號已經有一篇排在 10 分鐘以內，回應帶 `nearest_publish_at` | 什麼都沒排。換一個至少隔 10 分鐘的時間，或先取消那篇。這個 skill 的計畫本來就隔 60 分鐘，碰到多半是網站上另外排過 |
| `publish_at_in_past` | 時間已經過了，回應帶 `server_now` | 跟使用者重新選時間，不要自己往後推 |

暫時性的錯誤：

| code | 怎麼做 |
|---|---|
| `rate_limit_exceeded` | 照 `retry_after_seconds` 等一次。`window` 是 `daily` 時今天不再打，把 `user_message` 告訴使用者 |
| `daily_api_cap_reached` | 這個帳號過去 24 小時經 API 發滿上限（150 篇）。`reset_at` 之前不要再發。跟呼叫次數的 `rate_limit_exceeded` 是兩回事 |
| `publishing_in_progress` | 這篇正在發。一分鐘後讀一次，不要改它 |
| `guardrails_changed`、`status_changed` | 設定或狀態被別人改了。重新讀一次再決定 |

回報問題時附上回應裡的 `request_id`。

## 額度

每把正式金鑰每天的呼叫次數：免費與試用 50 次，Connect 500 次，Pro 1,000 次，Business 5,000 次，台北時間 0 點重設。
免費額度下不要輪詢。`list_pending_replies` 與 `list_events` 每查一次都算一次，一小時查一次就好。
`get_approval`、`get_my_usage`、`disable_this_key` 不算額度。
