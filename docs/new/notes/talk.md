# 進度筆記：5 說（聊天、通知、推播、Email、LINE、雲端檔案、Line雲端頻道）

對話被壓縮後先看這份。資料夾 `/home/user/wt/talk`，分支 `w/talk`，本機埠 8860–8869，資料表編號 0500–0599。

## 順序與進度
- [x] 1 `notices`：通知清單、推播、Email、待辦提醒、每週報告、主動提醒、compat；搬資料 `notices.mjs`（測試 `notices.test.ts`、`notices-time.test.ts`；畫面、後台頁在 4、5）
- [x] 2 `chat`：聊天室（Durable Object）、清單、好友、群發、每週備份、假的 Durable Object；搬資料 `chat.mjs`
- [x] 3 `line`（官方 LINE）伺服器
- [x] 3 `locker`（雲端檔案、Line雲端頻道）伺服器：全部網址、背景工作、復原、預覽卡、舊網址、聊天傳檔、後台（測試 `locker*.test.ts`）
- [x] 4 畫面①聊天＋通知：`features/chat`、`features/notices`（清單、聊天室、找、＋、轉傳、加好友、AI助理、上方提醒、手機通知）；通知設定 `/me/settings/notices`、發送紀錄 `/me/notices/log`
- [x] 4 畫面：②雲端檔案四頁＋Line雲端頻道＋課程檔案下載（`features/depot`）③群發（`features/chat/broadcast`）、LINE 綁定（`features/line`）④後台「溝通」由 3 後台做，我補 LINE 引導頁（`features/admin/open-guide`）
- [x] 5 搬資料 `locker.mjs`（含 LINE）；做完跑 `tools/move/old-links.mjs … --only 雲端`（先跑 `tools/move/run.mjs` 轉好）：把工具裡 `kind: "file"` 的檢查改成真的問 `GET /locker/files/:id`，`/f/…` 575 個、`/TW…/LINE/2026-xxxxx` 406 個都要打開同一個檔案；真的沒搬的在工具裡寫清楚原因、不算進去
- [x] 6 `5-說.md` 由核對的人勾，我重看過一遍：沒有勾錯的，只有 5-062 後台少了常見原因（已補）
- 每做完一段：從 `w/lead` 併回來；用 `node --no-warnings tools/look/run.mjs --out <夾> --port 8861 --size phone|pad|desk <網址…>` 跑三種寬度，有 ✗ 的都要看過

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
- `kernel/sources.ts` 的 `ReportParts`＋`Domain.report`：每週報告的推薦、熱門（2 看）、徽章、金句（6 走）各自登記，沒人登記那一段就不出現。
- `kernel/org.ts`：`rolesList`、`holders(b, 職務, 中心?)`、`hqMembers`：發通知找人用，名冊沒回答就用上一次的名單（權限判斷不可以用這一份）。
- `kernel/ctx.ts`：`c.self`＝只有本人才能看的東西（聊天、通知、私人檔案）用這個；超級管理員用別人的身分看時會擋下。
- `apps/learn/dev/outside.ts`：假的推播、寄信、LINE（測試和本機共用；本機看 `/dev/out`）。
### 通知
- 網址：`/notices`（`group`、`after`）、`/notices/read`、`/notices/pulse`（未讀通知＋未讀聊天）、`/notices/settings`、`/notices/log`、`/notices/homework`、`/todos`、`/push/*`、`/homework/total`；後台 `/admin/notices`、`/admin/notices/weekly`、`/admin/watches`、`/admin/schedule-remind`。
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
| `people.ts` `hq.ts` | 誰和我有關係、加好友、寰宇總部（`@secretary`）有哪幾位、各能做什麼 |
| `center.ts` `roles.ts` | 中心（`@center:中心編號`）誰看得到；這次用誰的身分（自己／總部／中心） |
| `broadcast*.ts` | 群發：發送時只存一份，會員打開 App 時 `catchUp` 才放進他的對話。`broadcast-may.ts` 判斷能用哪些身分、一天幾次；`broadcast-who.ts` 決定最多能發給誰 |
| `share.ts` `search.ts` `links.ts` `files.ts` | 分享給好幾位、搜尋、連結預覽、和雲端檔案的出入口 |
| `merge.ts` `backup.ts` | 合併帳號、每週備份 |

### 群發的三種身分（杜杜龍 2026-12-27）
全部在伺服器判斷，畫面只照 `/chat/broadcast/access` 顯示。網址上的身分：不寫＝自己、`as=sec`＝總部、`as=c-中心編號`＝中心；群發頁用 `hq`、`c-中心編號`。
| 身分 | 誰能用 | 最多發給誰 | 次數 |
|---|---|---|---|
| 自己（右上角） | 後台「溝通 › 聊天」設的獎銜以上（預設 15%），超級管理員不受限；不到的看得到、寫原因和現在的獎銜 | 自己的好友、同中心、上線、下線（自己加的分類不算；不寄給創辦人） | 後台設，預設一天 3 次；取消的預約不算，收回的算 |
| 寰宇總部 | 超級管理員固定；後台名單上打開「可以群發」的人（沒指定過＝有總部秘書職務的人）。「可以看和回覆」是另一個開關 | 全體會員 | 不限 |
| 中心廣播系統 | 超級管理員、秘書（全部中心）；會長、審核員、課務、音控、票務、活動（自己有職務的中心）；那個中心的小編（只在他還屬於那個中心時） | 那個中心的會員 | 不限 |
- 會員看到的是「○○中心」，不知道是哪一位；回覆進那個中心的信箱。職務或小編拿掉的當下就看不到。換中心的會員舊對話留著，不再收到舊中心的新廣播。
- 中心訊息只響那個中心有職務的人和小編。總部的人看得到、畫面會更新，但不響，也不算進底部的紅點（全部中心都算會清不完）。超級管理員沒有加進總部名單時，總部的訊息也不響。
- 預覽版（`PREVIEW=1`）和正式版共用正式資料，舊的正式版不認得中心對話：所以預覽版不開中心對話，中心廣播存成 `hold`，不排工作、舊程式也不會碰。**上線後不會自動發**，要到群發頁的紀錄按「發出」，名單照那時候重算。
- 資料表只加：`chat_secretaries.can_read／can_send`、`chat_shares.role`、兩個索引（`0004_center.sql`）。
- 不做：「不再收這個人的群發」（杜杜龍 2026-12-27「不要此功能」）。

決定過的：
- 聊天資料庫是新的 `hg-chat`（舊的 `learn-chat` 留著當備份）；**訊息留在原本的房間**，所以對話編號永遠不變，新的對話從 1000001 號開始（換回舊版時不會撞號）。
- 清單的分類（2026-12-28）：全部、好友、中心（再按＝會後會）、團隊（上線＋下線）、AI。資料庫 `chat_tags` 還是 4＝上線、8＝下線，有一個就算團隊；舊畫面送 `up`／`down` 一律當成 `team`。`tab=ai` 回 `bots`（只有可以問的人；三位 AI助理只在「全部」，紅點也只在那裡，杜杜龍 2026-12-28），總部和中心的信箱沒有這一類。
- `GET /chat?v=` 帶上次的版本，沒變就回 `{ same: true }`，不讀資料庫。
- 即時連線 `GET /chat/live`：一位一條，接全部聊天的新事情；前台只會說 `look:對話編號`（正在看哪一間）和 `ping`。關閉碼 4000＝請重連、4001＝登出了。斷線時前台改成定時問（`/notices/pulse` 也有最新一則 `say`）。
- 正在看那一間又真的讀到了，就不響手機；開著卻沒讀到，等 6 秒照響。
- 收回：兩邊的畫面、清單、備份都換掉；還沒看的那一張手機通知換成「已收回訊息」。
- 群發的「誰還沒看」：全體會員那種沒有名單，從會員名冊扣掉看過的。
- 合併帳號不拆聊天室：原本那一間的內容留著不動（真的要拆時人工處理得到）。
- 每週日 03:20 備份有變動的聊天室到 `backup/chat/日期/`，留八份；只備份在最舊那份裡的會先重存。

## 官方 LINE（伺服器，`apps/learn/src/domains/line/`）

一則訊息的路：`webhook.ts`（驗簽章、先存進 `line_inbox`、馬上回 200）→ `inbox.ts`（存檔：小的當場存好用同一次回覆說完；大的先占分享編號、背景 `line.save`）→ `cards.ts`（回覆的卡片）→ `actions.ts`（按鈕：誰看得到、收回、上架）。
- 只用免費的回覆訊息，從不主動推播；回覆憑證過期就安靜略過。同一則送兩次只做一次（`line_inbox` 以訊息編號為鍵）。
- 還沒綁定的人傳的先保留（`hold.ts`），綁好以後自己補存。
- 創辦人傳的一律「寰宇白金以上」，不問；他的綁定只有他自己和超級管理員能解除，別人改不走（`bind_locked`，2026-12-27）。
- 上架課表、海報（`poster.ts`、`publish.ts`）：檔案頁也用同一套；收回時把中心原本的那一張放回去。
- 圖文選單照舊（`menu.ts`，`VERSION` 沒變就不重做）。

## 雲端檔案（伺服器，`apps/learn/src/domains/locker/`）

| 檔案 | 做什麼 |
|---|---|
| `see.ts` | **誰看得到，全站只有這一份**；檔案頁、清單、搜尋、動態牆、預覽卡、讚、留言都問它 |
| `quota.ts` | 能不能用、容量、新檔案誰看得到（`levelFor`：創辦人固定白金以上） |
| `save.ts` | **唯一會新增檔案的地方**（LINE、App、聊天、視頻號都走這裡）；一樣的東西回原本那一個 |
| `fill.ts` `grab.ts` | 背景：照片壓小、縮圖、長度、連結標題和預覽圖；視頻號請繁星捕手下載成影片 |
| `files.ts` `many.ts` `folders.ts` `desk.ts` `edit.ts` | 新增、改、換內容、搬、刪、資料夾；全部可以復原 |
| `page.ts` `facts.ts` `raw.ts` | 整櫃、檔案頁、資訊；有時效的檔案網址（`/api/v2/locker/raw`，簽名和舊網站一樣） |
| `search.ts` `feed.ts` `rank.ts` | 搜尋；動態牆怎麼排（純計算在 `rank.ts`） |
| `at.ts` `tiles.ts` `spot.ts` `tell.ts` `merge.ts` `clean.ts` `admin.ts` | 認網址和預覽卡、清單小卡、給讚和留言問的、通知訂閱的人、合併刪除帳號、回收桶滿 30 天、後台 |

決定過的：
- 檔案本身在 4 編的檔案庫（同一份內容只存一份），這裡只記「誰的、叫什麼、誰看得到」。
- 私密的連超級管理員、創辦人都看不到，用他的身分看也一樣；會員中心沒回答時回「請稍後再試」，不說沒有權限。
- 臉書、IG 的影片不下載，用官方播放器在站內看；視頻號下載成影片，下載不成就維持連結、可以再按一次；聊天裡貼的只留連結。
- 創辦人在聊天傳的檔案也是「白金以上」，但還放在「聊天檔案」裡時不列給別人看。
- 預覽卡只有公開、有連結的才寫檔名和放圖。
- 動態牆的順序放在 `?after=` 記號裡（每個檔案五個字），往下滑不會重排。
- 刪除＝回收桶 30 天；分享編號永遠不會再發給別的檔案。

## 聊天、通知的畫面（`apps/app/src/features/{chat,notices}`）
- 資料放在 React 外面：`home-store.ts`（清單）、`room-store.ts`（每一間）、`outbox.ts`（還在路上的）、`keep.ts`（手機先存，鍵 `hg:chat…`，登出清掉）；即時連線 `live.web.ts`；每一頁都在跑的是 `part.tsx`（登記在 `shell/always.tsx`）。
- 分頁紅點＝通知＋聊天（`/notices/pulse` 的 `n＋chat`），和推播帶的 `unread`、伺服器先畫的外框同一個算法；數字只從 `counts.ts` 改。
- 聊天室保留主選單（杜杜龍 2026-12-18），鍵盤打開才收起；`shell/where.ts` 的 `ALONE` 不可以再放 `/chat/`。
- 泡泡顏色在 `packages/kit/src/theme/tokens.ts` 的 `chatLight／chatDark／chatMark`，不跟佈景變。
- 別頁要分享到聊天：`features/chat/forward.tsx` 給 `items`（`ChatDraft[]`，不用 cid）。
- 背後上傳全站一套：`features/files/uploads.ts` 的 `uploadLater(檔案, 傳好以後做什麼, 進度)`，狀態列 `upload-bar.tsx` 每一頁都看得到；雲端檔案也用它。
- 會自己長高的輸入框用 `@kit/ui/grow-input.tsx`（iPhone 不支援 `field-sizing`）。`Text` 的 `fontSize` 會自動放大，不可以自己再乘 `fs()`。
- 手機通知的登記在 `features/notices/push.web.ts`；登出時把這一台的登記作廢（`push-watch.tsx`），下次登入自動接回。

## 做畫面時要接的（帶頭給的現成零件，不要另寫）

- 「通知設定」頁最上面放 `<InstallCard />`（`@/shell/install/card.tsx`）：還沒放到主畫面的手機才會自己出現提醒卡（iPhone 要放到主畫面才收得到手機通知）。
- 第一次從主畫面圖示打開時問一次「要不要開手機通知」是這一區的：規則在 `docs/old-rules/member-central.md` 627–632 行；只問一次，記號 `first-open-push:asked`。
- 聊天分頁裡面又點進一層時：`apps/app/src/shell/again.ts` 的 `useAway("chat", 是不是在裡面)`、`useAgain`（亮著的分頁上出現小返回箭頭，再按一次回第一頁）。
- 主畫面圖示上的數字＝boot 的 `badges.chat`（`shell/icon-badge`），要和推播裡送的 `unread` 同一個算法。
- 語音輸入用 `@kit/voice`。畫面共用元件用 `@kit/ui`（本機 `/dev/kit` 看）。
- 播放器、留言板由「2 看」做（`features/play/player`、`features/social/talk`），檔案頁直接用。
- 在 App 裡看檔案（圖片、PDF、簡報、Word、Excel、文字）用 `viewFile()`（`apps/app/src/features/files/view.ts`），不要另做。
- 外層不擋手指一律用 `@kit/theme` 的 `through`，不要寫 `pointerEvents: "box-none"`（網頁上沒有作用）。

## 課程檔案下載（檔案庫）整塊歸我：清單 4-076～4-088（帶頭 2026-12-26）
4-089（文件第一頁封面、抽文字）留給「4 編」，他把結果寫進共用的表，我直接用。`domains/files` 的 `blobs.ts`、`upload.ts` 是他寫好的底層，照用。
順序：先 `/me/space`、`/TW…/LINE`、`/f/:id`、`/channel`，再做 `/files`、`/tag/…`。
- 舊檔案庫 81 個檔（簡報 57、影片 21、文件 3）全部是課程教材裡用到的；資料夾、版本、申請、上傳中都是 0 筆。直接從目錄列出教材裡 `kind:"file"`（不含音檔），權限完全跟著課程（`c.gate().lesson(l).open`），不另做一套。
- 要另外存的：檔案標籤（`file_brands` 99 列，其中 70 列是「未分類」、真的標籤 29 列）、標籤的永久編號／短網址／圖示（`file_tag_links` 50）、分類圖片（`file_cats` 36）、下載統計（`file_stat_days` 41、`file_log` 16）、訂閱品牌 `brand_subs`、`tag_requests`。文件內文（`file_text` 63、`doc_pages` 888、`doc_imgs` 1743）由 4 編搬。
- 舊網址 `/f/<檔案庫編號>` 要轉到用它的那一筆教材（留「舊編號→檔案」對照）；雲端檔案頁也用 `/f/<編號>`，兩邊要分得出來。`locker_items` 裡 `owner_sub='fm-library'` 的 81 筆是檔案庫的留言和讚，也由我搬。
- `/files?brand=` 舊連結要能開（`notices/subs.ts`、`find/heads.ts` 都連到 `/files`）；`/tag/編號`、`/tag/短名` 的預覽卡用 Domain 的 `card`（現在 share 已有 `/tag` 的卡；舊規則「名稱 圖示 夥伴頻道共享」「共 N 個檔案」）；樣品圖 `design/out/adm-library.png`、`adm-dlib.png`。
- 資料夾、版本、申請新標籤雖然現在是 0 筆，功能要留（清單上每一項都要能用），畫面做簡單：常用的放前面，少用的收進「更多」。

## 2026-12-26 帶頭調整分工（最新，以這裡為準）
- 後台「溝通」七頁（聊天、通知、官方 LINE、雲端檔案、Line雲端頻道、主動提醒、課表上傳提醒）改由「3 後台」做，我不用做；他用我現有的 /admin/… 網址，缺的會問我。
- 我的順序：**搬資料 locker.mjs（最優先，演練在等）** → 雲端檔案畫面（/me/space、/TW…/LINE、/f/:id、/channel）→ 檔案庫（4-076～4-088，加上後台 4-090～4-098 需要的伺服器）→ 群發、/line/bind → 打勾。
- old-links.mjs 用真資料跑，只剩 /f/… 575 個、/TW…/LINE/2026-… 406 個等 locker.mjs。
- 雲端畫面已寫：`apps/app/src/features/locker/{core.ts, acts.ts, frame(.web).ts}`＋`apps/app/tests/locker-core.test.ts`；伺服器多一支 `GET /locker/options`（各獎銜容量、可選的獎銜和中心、我管得到的中心）。
- 規則以 line-locker#78 為準：點檔案直接進檔案頁（不再跳選單）；「⋯」選單放在檔案頁和清單列；縮圖不寫日期、長度在右下。

## 2026-12-26 檔案庫（課程檔案下載）的伺服器和搬資料
- 伺服器 `domains/depot/`（表 `0504_depot.sql`、格式 `packages/shared/src/depot.ts`、測試 `tests/depot.test.ts`）：課程教材的檔案自動列進來；直接放進來的存在雲端檔案那幾張表，主人寫 `depot`，改名、換內容、誰看得到、刪除、資料夾都用 `/locker/…` 帶 `owner:"depot"`。
- 標籤＝品牌＋課程的分類，永久編號 `/tag/12`；課程自己帶的標籤要到課程裡改；分類全站改名、合併、刪掉（`/admin/terms`）標籤跟著走。
- 搬資料 `tools/move/domains/library.mjs`：以前的 81 個檔案全部對到教材（`depot_old`），舊網址 `/f/<舊編號>` 會打開那一堂課。訂閱的分類由 `watch.mjs` 搬（`follows` 的 `tag`）。操作紀錄交給 `admin.mjs` 照時間排在一起。

## 現在（2026-12-26 下午）
- 全部畫面做完，手機、平板、電腦、簡單畫面都看過；`tools/check-old.mjs` 前台、後台都還缺 0。
- 檔案庫搜尋也找「文件裡面的字、影片講過的話」（`depot/inside.ts`），打不開的檔案不說裡面有什麼。
- 「自訂」裡只勾了所有會員的，畫面寫「所有會員」（`levelWord`、`justMembers`，伺服器多給 `all`）。
- `/chat/to?m=會員編號`、`?sub=編號` 直接開聊天：已經可以聊就進聊天室，還不行就停在加好友。
- 附件挑選（照片、檔案、雲端、教材、名片）聊天室和群發共用 `features/chat/sink.ts`。
- 只有上線以後才能試的：真的手機通知、離線收通知、官方 LINE 真的收送、真的寄信。
- 測試工具的怪事：Playwright 點過畫面以後馬上直接換網址會等七八秒（這台電腦的瀏覽器才有），換頁等待放 40 秒就好；中文檔名的檔案用 `setFiles` 放不進去。
