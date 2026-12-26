> 這是虛構示範。人物、店家、貼文與數字都不是真的。

# 乾跑：直接排程（保守金鑰，排程也先問你）

```
== 排程計畫（直接排程） ==
[說明] 回應裡如果有 warnings（例如排在半夜、文字裡有「昨天」「剛剛」但隔天才發），先給你看再繼續。
[說明] 乾跑模式：只印出計畫，不呼叫任何工具。
1. 呼叫 get_me（不需要權限，唯讀）
   參數 {}
   用途 確認方案、金鑰種類與每項權限（允許、先問我、拒絕）。
2. 呼叫 list_accounts（權限 read，唯讀）
   參數 {}
   用途 確認要操作的帳號在你連結的清單裡。
3. 呼叫 publish（權限 content:schedule，寫入，會先問你）
   參數 {"account_id":"acc_demo_pro","text":"昨天有位老闆拿著存摺來，說整年沒對過帳，不知道公司到底有沒有賺。\n我們花了一個下午，把收進來的跟還沒付的分開。\n他看著那張表說，原來我一直以為的賺，是還沒付的錢。\n\n每個月花半小時對一次，年底就不用花一個下午。","publish_at":"2026-12-11T21:00:00+08:00","idempotency_key":"threads-autopilot-2b77346eb4c4"}
   用途 第 1 篇排在 2026-12-11T21:00:00+08:00。帶冪等鍵，重送不會變兩篇。
   注意 這把金鑰的 content:schedule 權限是「先問我」。會回 approval_required：把確認連結原樣交給你，你在 mindthread.tw 按確認後伺服器自己執行，AI 每 15 秒查一次 get_approval，不重送。
4. 呼叫 publish（權限 content:schedule，寫入，會先問你）
   參數 {"account_id":"acc_demo_pro","text":"報稅不是等到 15 日那天才開始，是從你收到第一張發票就開始了。\n收到就拍照，當週就分類。\n月底對一次有沒有漏。\n\n等到申報月才翻抽屜，漏掉的通常就是找不到的那幾張。","publish_at":"2026-12-12T21:00:00+08:00","idempotency_key":"threads-autopilot-71631f735b0c"}
   用途 第 2 篇排在 2026-12-12T21:00:00+08:00。帶冪等鍵，重送不會變兩篇。
   注意 這把金鑰的 content:schedule 權限是「先問我」。會回 approval_required：把確認連結原樣交給你，你在 mindthread.tw 按確認後伺服器自己執行，AI 每 15 秒查一次 get_approval，不重送。
5. 呼叫 publish（權限 content:schedule，寫入，會先問你）
   參數 {"account_id":"acc_demo_pro","text":"前幾天有位老闆問我，為什麼他的帳每個月都對不起來。\n我請他打開公司帳戶的明細。\n裡面有房租、有進貨，也有他女兒的補習費。\n\n帳戶分開不是為了好看，是為了讓每一筆錢都說得出去哪了。","publish_at":"2026-12-13T21:00:00+08:00","idempotency_key":"threads-autopilot-fc221315d764"}
   用途 第 3 篇排在 2026-12-13T21:00:00+08:00。帶冪等鍵，重送不會變兩篇。
   注意 這把金鑰的 content:schedule 權限是「先問我」。會回 approval_required：把確認連結原樣交給你，你在 mindthread.tw 按確認後伺服器自己執行，AI 每 15 秒查一次 get_approval，不重送。
6. 呼叫 list_schedules（權限 read，唯讀）
   參數 {"account_id":"acc_demo_pro"}
   用途 讀回排程，確認每篇的時間與狀態。
```

# 乾跑：一句話開海巡（OAuth 連線）

```
== 雲端海巡設定 ==
[說明] 你說好的才 approve_pending_reply（可以附你改過的文字），不要的 reject_pending_reply，被退回的貼文不會再提。
[說明] 回覆要補細節、親身經驗或不同觀點。只有稱讚的草稿建議退回。
1. 呼叫 get_cloud_patrol（權限 read，唯讀）
   參數 {"account_id":"acc_demo_pro"}
   用途 先讀現在的海巡設定與今天已回幾則。
2. 呼叫 set_cloud_patrol（權限 content:write，寫入）
   參數 {"account_id":"acc_demo_pro","keywords":["記帳","創業 報稅","#開公司"],"daily_cap":10,"review_before_reply":true,"only_main_posts":true,"mode":"reply","enabled":false}
   用途 把關鍵字、每日上限、先審再送都設好，開關先保持關閉。
3. 呼叫 list_pending_replies（權限 read，唯讀，等你核准後才執行）
   參數 {"account_id":"acc_demo_pro"}
   用途 開啟之後：列出待審的回覆草稿，逐則給你看原貼文與草稿。免費方案每 60 分鐘查一次就好，每查一次算一次額度。
[你要做] 到 mindthread.tw 的海巡頁把開關打開。用 AI 連線（OAuth）不能代你開海巡，這是刻意的設計。
```

# 乾跑：開自動回覆

```
== 自動回覆設定 ==
[說明] 客訴、報價、敏感問題不要交給自動回覆，建議你本人接手。
1. 呼叫 get_account_settings（權限 read，唯讀）
   參數 {"account_id":"acc_demo_pro"}
   用途 讀現在的設定與護欄版本（etag）。
2. 呼叫 update_account_settings（權限 accounts:guardrails，寫入，會先問你）
   參數 {"account_id":"acc_demo_pro","auto_reply_enabled":true,"reason":"Threads Autopilot：開啟自動回覆"}
   用途 開啟自動回覆。伺服器把「開啟」算成放寬護欄，可能要你在網站按確認。
   注意 這把金鑰的 accounts:guardrails 權限是「先問我」。會回 approval_required：把確認連結原樣交給你，你在 mindthread.tw 按確認後伺服器自己執行，AI 每 15 秒查一次 get_approval，不重送。
```
