# 進度筆記：5 說（聊天、通知、推播、Email、LINE、雲端檔案、Line雲端頻道）

對話被壓縮後先看這份。資料夾 `/home/user/wt/talk`，分支 `w/talk`，本機埠 8860–8869，資料表編號 0500–0599。

## 順序與進度
- [x] 1 `notices`：通知清單、推播、Email、待辦提醒、每月報告、主動提醒、compat；搬資料 `notices.mjs`（測試 `notices.test.ts`、`notices-time.test.ts`；畫面、後台頁在 4、5）
- [ ] 2 `chat`：聊天室（Durable Object）、清單、好友、群發、每週備份、假的 Durable Object；搬資料 `chat.mjs`
- [ ] 3 `line`＋`locker`（含 Line雲端頻道）；搬資料 `line.mjs`、`locker.mjs`
- [ ] 4 畫面：聊天分頁、聊天室、通知、雲端檔案、Line雲端頻道、背景程式 sw.js
- [ ] 5 後台頁、`5-說.md` 打勾

## 帶頭的更正（蓋過交辦說明）
- 沒有「群組聊天」，只有一對一；「群組」指群發。聊天室的資料格式要留以後加群組的空間。
- 雲端檔案的「共同協作」永久移除，不做。
- 聊天內容在 Durable Object 房間裡（房間名 `c`＋對話編號、信箱旗子名＝會員編號、`chat-v1` 不能改）；欄位只能加不能改；要有「舊房間換新程式後訊息都還在」的測試。
- 聊天每週備份到 R2 `backup/chat/<日期>/`，房間要有內部用的 `export`。
- VAPID 鑰匙不換；`owner_alerts` 要搬。
- 停機搬家那幾分鐘 LINE 的通知由大門存起來、開站後重送：webhook 要能重複收同一則，過期的 replyToken 安靜略過。

## 設計決定
### 地基（我改過的共用檔，要寫進回報）
- `kernel/notify.ts` 重寫：同一個 `group` 在時間窗內（預設 24 小時）更新那一則，不再響一次；`hours`、`add`（內容接名字）、`again`（再響一次）、`once`。要和別的寫入一起成功用 `notified(b, n)`→`{ list, wake }`。
- `kernel/setting.ts`：`loadSetting`、`saveSetting`（帶 ver 防兩個人互蓋、可復原、留紀錄），復原登記在 core 區的 `setting`。
- `kernel/sources.ts`＋`Domain.todos`／`Domain.watches`：各區登記「要人處理的事」和「主動提醒」；聊天的 AI助理、後台「今天」、早上的提醒共用。
- `kernel/net.ts`：對外連線的唯一出口 `net.fetch`（推播、LINE…），測試和本機換成假的。
- `packages/shared/src/talk.ts`、`notice-types/def.ts`（多了 `follow` 分類、`none` 固定不響、`daily` 每天一封、`hidden`、`old`）。
- `kernel/sources.ts` 的 `ReportParts`＋`Domain.report`：每月報告的推薦、熱門（2 看）、徽章、金句（6 走）各自登記，沒人登記那一段就不出現。
- `kernel/org.ts`：`rolesList`、`holders(b, 職務, 中心?)`、`hqMembers`：發通知找人用，名冊沒回答就用上一次的名單（權限判斷不可以用這一份）。
- `kernel/ctx.ts`：`c.self`＝只有本人才能看的東西（聊天、通知、私人檔案）用這個；超級管理員用別人的身分看時會擋下。
- `apps/learn/dev/outside.ts`：假的推播、寄信、LINE（測試和本機共用；本機看 `/dev/out`）。
### 通知
- 網址：`/notices`（`group`、`after`）、`/notices/read`、`/notices/pulse`（未讀通知＋未讀聊天）、`/notices/settings`、`/notices/log`、`/notices/homework`、`/todos`、`/push/*`、`/homework/total`；後台 `/admin/notices`、`/admin/notices/monthly`、`/admin/watches`、`/admin/schedule-remind`。
- 訂閱按下去叫 `announceFollow(c, 種類, 編號)`（`domains/notices/subs.ts`）；發課程更新、廣播的叫 `logSent`（`list.ts`）留發送紀錄。
- 課表「誰還沒傳」由 6 走的 `domains/centers/schedules.ts` `uploadedSchedules` 給；現在回 null＝不知道，不提醒。
- 會員中心要提供 `mail/find {members}`→`{emails}`；沒有之前信都不會寄出去（留著等）。
- 推播：`push_at`＝最早可以送的時間；不能響的時段把它改成恢復的時間，不用每分鐘重掃整晚。
- 送達紀錄 `push_log`、`mail_log` 放在 hg-learn-events。
