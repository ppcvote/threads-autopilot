> 這是虛構示範。人物、店家、貼文與數字都不是真的。

# 乾跑：先看要讀什麼資料

```
== 學語氣要讀的資料 ==
1. 呼叫 get_me（不需要權限，唯讀）
   參數 {}
   用途 確認連線與權限。
2. 呼叫 list_accounts（權限 read，唯讀）
   參數 {}
   用途 列出帳號讓你選。
3. 呼叫 get_top_posts（權限 read，唯讀）
   參數 {"account_id":"acc_demo_personal","limit":50,"metric":"views","days":90}
   用途 讀近 90 天觀看最高的 50 篇與每篇數字。
4. 呼叫 analytics_insights（權限 read，唯讀）
   參數 {"account_id":"acc_demo_personal","period":"30d"}
   用途 讀近 30 天整體成效與表現較好的時段。
5. 呼叫 get_account_settings（權限 read，唯讀）
   參數 {"account_id":"acc_demo_personal"}
   用途 讀現有人設與發文時段。
```

# 乾跑：把 3 篇放進審核佇列（預設流程，標準金鑰）

```
== 排程計畫（審核佇列） ==
[說明] 審核佇列照帳號的發文時段依序發，一個時段一篇，從你核准之後算起。每篇要指定確切日期，就改用直接排程。
[說明] 乾跑模式：只印出計畫，不呼叫任何工具。
1. 呼叫 get_me（不需要權限，唯讀）
   參數 {}
   用途 確認方案、金鑰種類與每項權限（允許、先問我、拒絕）。
2. 呼叫 list_accounts（權限 read，唯讀）
   參數 {}
   用途 確認要操作的帳號在你連結的清單裡。
3. 呼叫 update_account_settings（權限 content:write，寫入）
   參數 {"account_id":"acc_demo_personal","schedule_times":"21:00,22:00","reason":"Threads Autopilot：把發文時段改成日曆選的時段"}
   用途 把帳號的發文時段從「09:00,12:30」改成「21:00,22:00」。佇列裡的貼文會照這些時段輪流發。
4. 呼叫 add_library（權限 content:write，寫入）
   參數 {"account_id":"acc_demo_personal","status":"draft","items":[{"text":"上週帶新人改一張稿，我講了三次他還是改錯。\n第四次我沒講怎麼改，只講這個頁面是給第一次來的人看的。\n他十分鐘就改好了，比我想的還好。\n\n原來我一直在交代做什麼，沒交代為什麼。"},{"text":"做設計 8 年，我最常改的東西只有一個：字的大小。\n顏色、圓角、陰影都可以晚點再說。\n字太小，使用者連你想說什麼都看不到。\n\n下次覺得畫面怪怪的，先把內文放大一級試試。"},{"text":"面試官不是在看你做了什麼，是在看你怎麼決定不做什麼。\n每個案子都會有三四個被你放棄的方案。\n把它們留一頁在作品集裡，寫下為什麼不選。\n\n那一頁通常是整場面試聊最久的地方。"}]}
   用途 第 1 批共 3 篇，放進文案庫的草稿（審核佇列）。這一步不會發出任何東西。
5. 呼叫 bulk_queue_library（權限 content:schedule，寫入，等你核准後才執行，會先問你）
   參數 {"ids":["<add_library 回傳的 ids[0]>","<add_library 回傳的 ids[1]>","<add_library 回傳的 ids[2]>"]}
   用途 你說「全部核准」之後才執行：把第 1 批草稿排進發文佇列，照帳號時段自動發。
   注意 這把金鑰的 content:schedule 權限是「先問我」。會回 approval_required：把確認連結原樣交給你，你在 mindthread.tw 按確認後伺服器自己執行，AI 每 15 秒查一次 get_approval，不重送。
6. 呼叫 list_library（權限 read，唯讀，等你核准後才執行）
   參數 {"account_id":"acc_demo_personal","status":"queued"}
   用途 讀回佇列，確認每篇的位置與下一次發文時間（next_publish_at）。
[你要做] 到 mindthread.tw 的文案庫（手機也可以）逐篇看過，按「排入隊伍」。或回我「全部核准」，我再執行下一步。
```
