# 示範

三種帳號，各走一遍學語氣、排 14 天、寫文、排程。人物、店家、貼文與數字都是虛構的。

| 資料夾 | 帳號類型 | 示範的重點 |
|---|---|---|
| [personal-brand](personal-brand/) | 個人品牌：產品設計師 | 有 MindThread 連線。語氣檔照成效歸納，三篇放進審核佇列 |
| [small-shop](small-shop/) | 小店：巷口咖啡店 | 沒有 MindThread 連線。貼文自己貼上，產出手動發文清單 |
| [professional-service](professional-service/) | 專業服務：記帳士事務所 | 受監管行業的禁用詞。直接排程（排程也先問你）、一句話開海巡、開自動回覆 |

每個資料夾裡的檔案：

| 檔案 | 是什麼 | 怎麼來的 |
|---|---|---|
| `posts.json` | 過去的貼文與每篇成效 | 虛構資料，格式跟 MindThread `get_top_posts` 的回傳一樣 |
| `topics.json`、`facts.json` | 題材關鍵字、可以用的事實與數字 | 手寫 |
| `voice-stats.md` | 語氣統計 | 腳本輸出 |
| `voice.md` | 語氣檔 | AI 照統計與貼文歸納 |
| `calendar-14d.md`、`calendar-14d.json` | 14 天內容日曆 | 腳本輸出 |
| `drafts.json`、`drafts.md` | 三篇示範貼文，每篇 3 個開頭 | AI 照語氣檔寫，通過檢查腳本 |
| `schedule-dryrun.md` | 排程、海巡、自動回覆的乾跑計畫 | 腳本輸出 |
| `weekly-report.md` | 週報 | 腳本輸出 |

標「腳本輸出」的檔案由 `node examples/build-examples.mjs` 產生，測試會確認它們跟腳本現在的輸出一字不差。
