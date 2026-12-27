# Threads Autopilot（脆自動駕駛）by MindThread

教你的 AI 用你的語氣經營 Threads，而且真的發得出去。
走 Meta 官方 Threads API：排好就能關電腦，貼文照時間發，自動回覆與海巡在伺服器上 24 小時跑。
不開瀏覽器替你點，不用給密碼，走的是 Meta 開放給工具的官方授權。

[English](README.en.md)　｜　[安裝](INSTALL.md)　｜　[示範](examples/)　｜　[乾跑紀錄](demo/)

## 它做什麼

一個給 Claude Code、Codex、Cursor、ChatGPT、Muse 用的 skill。六個模式：

| 模式 | 你說 | 它做 |
|---|---|---|
| ① 學語氣 | 學我的語氣 | 讀你過去的貼文與每篇成效，歸納開頭、長度、題材、語氣，存成語氣檔。分得出哪種寫法有人看 |
| ② 內容日曆 | 幫我排 14 天 | 14 或 30 天，題材與時段照你的成效排，每週檢討後重排 |
| ③ 寫文 | 寫第一篇 | 照語氣檔與 Threads 規則寫，先給 3 個開頭讓你挑，寫完過檢查腳本 |
| ④ 排程發文 | 排進去 | 預設先放審核佇列，你核准才發。也可以指定確切時間直接排 |
| ⑤ 自動回覆與海巡 | 開海巡，關鍵字是手沖咖啡 | 一句話設定。海巡回覆草稿可以先給你審（預設開），有每日上限。自己貼文的自動回覆開啟後直接送出 |
| ⑥ 週報 | 這週怎麼樣 | 這週對比前四週、最好與最弱的貼文、下週三個建議 |

①②③ 不用任何帳號就能用。④⑤⑥ 接上 [MindThread](https://mindthread.tw)（有免費方案，註冊送 14 天試用，不用信用卡）。

## 跟瀏覽器自動點擊的做法差在哪

市面上另一種做法是讓 AI 操作你電腦上已登入的瀏覽器，替你點發文、點回覆。兩種做法的差別：

| | 瀏覽器自動點擊 | Threads Autopilot |
|---|---|---|
| 怎麼發 | 操作你已登入的瀏覽器 | Meta 官方 Threads API，OAuth 授權，不用密碼 |
| 電腦要開著嗎 | 要，瀏覽器也要開著 | 不用。排好之後伺服器照時間發 |
| 排程 | 多半只能在你叫它的當下發 | 精確時間排程，或照帳號時段輪發的佇列 |
| 24 小時回留言 | 做不到 | 自動回覆與雲端海巡都在伺服器上跑 |
| 跳出登入或驗證畫面 | 整批停下來等你 | 不靠瀏覽器畫面。Meta 仍可能限制帳號或要求驗證。授權快到期會通知你重新連結 |
| 成效資料 | 你截圖或手動填 | 從官方 API 讀回每篇的觀看與互動 |
| 發文前確認 | 在對話裡確認 | 對話確認，再加伺服器端的審核佇列，手機上也能核准 |
| 內容護欄 | 寫在提示詞裡 | 經 API 寫入或排程的貼文，伺服器用程式檢查字數、禁用詞、數字來源，可以設成違規就擋（回覆不在此列） |
| 平台規則 | 不經官方 API，帳號可能被限制，風險由你承擔 | 官方開放給工具的正門 |
| 費用 | 免費 | 學語氣、日曆、寫文免費。發文與回覆要 MindThread 帳號 |

照實說：官方 API 的帳號一樣可能被 Meta 限制或要求驗證，我們不宣稱零風險。也沒有人能保證觸及，Meta 自己都寫明不能承諾。

## 安裝

一行裝好 skill（Claude Code、Codex、Cursor 都用這行）：

```bash
npx skills add ppcvote/threads-autopilot
```

預設裝在目前的專案，加 `-g` 就每個專案都能用。需要 Node.js 22.20 以上。

要真的排程與發文，再接上 MindThread。跳過這步也能用學語氣、日曆、寫文。Claude Code 的接法：

```bash
claude mcp add --transport http mindthread https://mindthread.tw/api/mcp
```

接著在 Claude Code 裡輸入 `/mcp` 登入你的 MindThread 帳號，然後說：

```
學我的 Threads 語氣，然後排 14 天的內容，寫好前三篇給我看。
```

Claude Code 也可以改裝外掛，skill 與 MindThread 連線一次裝好，上面兩步都不用做（需要 Claude Code 2.1.275 以上，裝好一樣用 `/mcp` 登入）：

```
/plugin install threads-autopilot --marketplace ppcvote/threads-autopilot
```

Codex、Cursor、ChatGPT、Muse 怎麼接 MindThread，以及不用 npx 的手動裝法，見 [INSTALL.md](INSTALL.md)。

## 先看它會做什麼

- [examples/personal-brand](examples/personal-brand/)：個人品牌。語氣檔、14 天日曆、三篇示範貼文、放進審核佇列的乾跑。
- [examples/small-shop](examples/small-shop/)：小店。沒有 MindThread 帳號時的完整流程，產出手動發文清單。
- [examples/professional-service](examples/professional-service/)：專業服務。直接排程、一句話開海巡、開自動回覆的乾跑。
- [demo/](demo/)：六個模式從頭跑一次的終端紀錄，每一步印出會呼叫哪個工具與參數，不真的發。

示範裡的人物、店家、貼文與數字都是虛構的。

## 安全

- 沒有你當輪的確認，AI 不會寫入任何東西。排程前先印出計畫：哪個工具、什麼參數、哪篇排哪天。
- 預設進審核佇列，你核准才發。
- 每個帳號每天預設最多 3 篇，超過 10 篇不排。兩篇至少隔 60 分鐘。海巡前 7 天一律先審再送。
- 只操作你連結的帳號。不問密碼，不碰別人的帳號。
- 金鑰的每項權限可以設成「允許、先問我、拒絕」。設成先問我時，AI 只會拿到一個確認連結交給你，它不能替自己核准。
- 說「全部停下」會永久停用這把金鑰。

每個數字的出處在 [guardrails.md](skills/threads-autopilot/references/guardrails.md)。Threads 的規則整理在 [threads-rules.md](skills/threads-autopilot/references/threads-rules.md)，官方說的、數據看到的、我們的建議分開標。

## 乾跑

說「乾跑」，AI 只印出計畫，不呼叫任何寫入工具。
想完整演練到伺服器端，在 MindThread 建一把測試金鑰（`mt_test_` 開頭）：帳號與設定讀的是真資料，歷史貼文成效回的是示範資料，寫入只模擬，不會發到 Threads。

## 測試

```bash
npm test          # 情境測試，不需要網路與金鑰
npm run demo      # 六個模式的乾跑
npm run check-live  # 把工具快照跟 MindThread 線上的工具清單比對（需要網路，不需要金鑰）
```

需要 Node.js 18.17 以上。沒有任何相依套件。用 `npx skills add` 安裝那一步要 Node.js 22.20 以上。

## 限制

- 只支援 Threads。
- 圖片與影片要是公開的 https 網址，不能直接上傳本機檔案。
- 檢查腳本只認得阿拉伯數字，國字寫的數量要你自己核對。
- 一次最多讀回 50 篇貼文。帳號貼文很多時，語氣統計看不到排名更後面的貼文。
- ChatGPT 與 Muse 版沒有本機檢查腳本，規則由模型自己逐項檢查。
- Muse 的接法還在測試中。

## 授權

MIT。見 [LICENSE](LICENSE)。
