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

## 聊天（伺服器，`apps/learn/src/domains/chat/`）

一則訊息的路：`talk.ts send` → `post.ts post` → 房間（`rooms.ts` 外殼、`room.ts` 內容，Durable Object）→ 兩邊清單各一列（`chat_members`）→ `reach.ts tell` 送到開著的 App → 沒在看的響手機。
訊息一進房間就算傳成功；後面的步驟失敗，重送或下一則會自己補正（未讀直接用房間數的，不加減）。

| 檔案 | 做什麼 |
|---|---|
| `room.ts` `rooms.ts` | 一間聊天室、一個信箱（旗子＋即時連線）。類別名稱、房間名字 `c編號`、舊欄位都不能改 |
| `reach.ts` | 伺服器叫房間和信箱；帳號合併後還沒改好的房間在這裡補（`settle`） |
| `talk.ts` `post.ts` | 開對話、一頁、傳、已讀、收回、找字、跳日期 |
| `list.ts` `helpers.ts` `line-log.ts` `unread.ts` | 首頁清單、三位 AI助理、官方 LINE 那一列、紅點 |
| `people.ts` `hq.ts` | 誰和我有關係、加好友、寰宇總部（`@secretary`）有哪幾位 |
| `broadcast*.ts` | 群發：發送時只存一份，會員打開 App 時 `catchUp` 才放進他的對話 |
| `share.ts` `search.ts` `links.ts` `files.ts` | 分享給好幾位、搜尋、連結預覽、和雲端檔案的出入口 |
| `merge.ts` `backup.ts` | 合併帳號、每週備份 |

決定過的：
- 聊天資料庫是新的 `hg-chat`（舊的 `learn-chat` 留著當備份）；**訊息留在原本的房間**，所以對話編號永遠不變，新的對話從 1000001 號開始（換回舊版時不會撞號）。
- `GET /chat?v=` 帶上次的版本，沒變就回 `{ same: true }`，不讀資料庫。
- 即時連線 `GET /chat/live`：一位一條，接全部聊天的新事情；前台只會說 `look:對話編號`（正在看哪一間）和 `ping`。關閉碼 4000＝請重連、4001＝登出了。斷線時前台改成定時問（`/notices/pulse` 也有最新一則 `say`）。
- 正在看那一間又真的讀到了，就不響手機；開著卻沒讀到，等 6 秒照響。
- 收回：兩邊的畫面、清單、備份都換掉；還沒看的那一張手機通知換成「已收回訊息」。
- 群發的「誰還沒看」：全體會員那種沒有名單，從會員名冊扣掉看過的。
- 合併帳號不拆聊天室：原本那一間的內容留著不動（真的要拆時人工處理得到）。
- 每週日 03:20 備份有變動的聊天室到 `backup/chat/日期/`，留八份；只備份在最舊那份裡的會先重存。

## 做畫面時要接的（帶頭給的現成零件，不要另寫）

- 「通知設定」頁最上面放 `<InstallCard />`（`@/shell/install/card.tsx`）：還沒放到主畫面的手機才會自己出現提醒卡（iPhone 要放到主畫面才收得到手機通知）。
- 第一次從主畫面圖示打開時問一次「要不要開手機通知」是這一區的：規則在 `docs/rules/member-central.md` 627–632 行；只問一次，記號 `first-open-push:asked`。
- 聊天分頁裡面又點進一層時：`apps/app/src/shell/again.ts` 的 `useAway("chat", 是不是在裡面)`、`useAgain`（亮著的分頁上出現小返回箭頭，再按一次回第一頁）。
- 主畫面圖示上的數字＝boot 的 `badges.chat`（`shell/icon-badge`），要和推播裡送的 `unread` 同一個算法。
- 語音輸入用 `@kit/voice`。畫面共用元件用 `@kit/ui`（本機 `/dev/kit` 看）。
- 播放器、留言板、站內看檔案由「2 看」做（`features/play/player`、`features/social/talk`），檔案頁直接用。
