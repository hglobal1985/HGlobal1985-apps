# 會員中心（幫手 1）進度筆記

## 做到哪
1. 完成：兩個資料庫的建表檔、名冊窗口、`member-kit` 的 `roster.ts`、`unit-id.ts`。
2. 完成：登入（大門 `/go/*`、三家 callback、以前來過嗎、請人幫我接回來、通行碼、`session/*`、`login/*`、舊接法轉送 `/auth/*/start`）、README 合約、wrangler 設定。
3. 完成：行動大學的登入 `apps/learn/src/domains/session`、`/api/v3/id/*` 轉送、`mail/find`。
4. 完成：會員資料寫入與後台（自己的資料、第一次填、審核、夫妻、上手、認名字、職務、組織、獎銜與獎章、協助窗口、合併與拆回、App 登記、通行金鑰…），全部在 `src/members/`、`src/routes/`。
5. 完成：停機開關 `closed.ts`、每分鐘的排程 `jobs/`、看門寄信、部署腳本 `scripts/{deploy,target,smoke}.mjs`。
6. 完成：搬資料 `tools/move/domains/id.mjs`（小工具在 `tools/move/lib/id-*.mjs`），打碼資料全部對得上，全部區一起試搬也沒有撞到。
7. 完成：`tests/keep-login.test.ts`（「已登入的人不可以被登出」）：`tests/old.ts` 把舊會員中心真的跑起來簽發登入 → 真的搬 → 新程式認同一組登入。
8. 完成：`/v1` 舊接法（逐欄比過，見 `會員中心舊接法.md`）、名冊和保險箱每日備份與還原、行動大學的 `domains/members`、會員相關的全部畫面、後台「人」全部的頁。
9. 完成：對外窗口（`outside.ts`，不在 Cloudflare 同一個帳號的 App 用鑰匙叫）、給開發者看的說明 `/handoff/<代號>`、舊網頁網址轉址（`pages.ts`）、每天整理（`jobs/clean.ts`）、錯誤週報放「今天」（`jobs/errors.ts`）、標準登入（`oidc/`）、緊急頁（`emergency.ts`）、學校科系和介紹人的打字建議。
10. 剩下的事都要在上線那天才做得到：真的 Cloudflare、LINE、Google、Apple 各登入一次（檢查清單在 `apps/id/README.md`）。

## 帶頭交代過的（做到那一段照做）
- 搬資料：框架在 `tools/move/`（README、`domains/{people,catalog}.mjs` 是例子）。`name: "id"`，認領 `old-id.sqlite` 62 張表和 learn 裡跟會員中心有關的設定。試跑：`node --no-warnings tools/move/run.mjs /tmp/claude-0/s/220054932546/scratchpad/mask <輸出資料夾> --only id`。創辦人＝舊 `ui_settings.founders`（JSON 會員編號，用 `m.setting("founders")`）寫進 `persons.founder`。這幾個舊設定要認領或寫明不搬：hglobal_systems、hglobal_initial、hg_system_once、hg_system_once_backup、people_migration、people_import_rest、account_merge_skipped。上台的人用 `m.maps.personOf(名字)` 查。
- 前台登入網址定案：`GET /api/v3/session/start?via=line|google|apple&back=/原本那一頁`、`GET /api/v3/session/callback`、`POST /api/v3/session/upgrade`（`{ refresh, access? }`）、`POST /api/v3/session/end`、`GET /api/v3/session/list`。
- `idClient` 帶頭寫好了（`packages/member-kit/src/id-client.ts`）；5xx 一律被 App 當成「忙線中」。
- 合併拆回：名冊事件 `split`（member＝被拆回來的舊編號、other＝原本併到誰）。

## 決定過什麼
- **人**：會員和人名簿同一張 `persons`（`registered`）。三種身分 `kind` 由資料庫自己算（`identity`＋`passed`），程式不能寫，才不會有一處忘了改。
- **獎銜、編號**放在直銷權 `dists`，夫妻兩個人指到同一筆，不用同步；「各自維持」才用 `persons.rank_own`。單身的人 `dist`＝自己的會員編號，綁成夫妻時新開一筆，解除就指回原本那一筆，獎銜自然退回。
- **上手** `uplines`：`linked` 確定是誰、`text` 只有文字（`target_id` 有值＝寫法一樣先當他，還沒有人按過對）。
- **搜尋**：名字拆成後半段存進 `person_parts`，打一部分的字也用得到索引。
- **登入的正本** `logins` 一張裝四種（新的、舊 App 憑證、共用登入、會員中心網頁），登出全部只要一句。
- **兩個資料庫一起改**：先寫保險箱（同一批放 `outbox`），再寫名冊（同一批留 `applied`），最後刪掉 `outbox`。
- 單位編號公式 `unitId(kind, 名字)`：公式不可以再改（測試有存一個答案）。
- 帶人的名單（team 的 down、all）：本人或配偶白金以上才給，窗口就擋好了。

- **走到一半的登入**全部存在保險箱 `codes`（單次、只存雜湊），三個 callback 網址共用；用瀏覽器記號 Cookie（`__Host-hgid_flow`）確認「從哪個瀏覽器出發就要從哪個回來」，換了瀏覽器要按一次確認。
- **沒看過的登入帳號**不會自動開帳號，也不會用信箱自動接：先問「你以前來過嗎」。只有舊接法 `/v1/auth/*` 沒有畫面可問，維持舊做法（驗證過的信箱剛好一位就接上）。
- **同一台裝置**＝同一筆共用登入（`logins.shared`）：在任何一款按登出，同一台的每一款一起登出。主畫面通行證換到的算另一台。
- **名冊 `viewer`** 遇到已合併的舊編號，直接回併過去的帳號，合併當下 App 才不會把人登出。
- 自己寫小路由，不用 Hono／zod（`apps/id/package.json` 那三個套件用不到，可以拿掉）。

- **換新的登入和舊憑證算同一台**（`logins.shared`）：在新版按登出，瀏覽器裡沒清掉的舊憑證一起失效，不會下次打開又登入回來。
- **行動大學登出一定會成功**：這裡先登出，會員中心沒回答就排工作 `session.close` 之後補送（工作裡只放登入編號，不放登入串）。
- **callback 的通行碼對不上**：先看是不是已經登入；沒有就自動再去 `/go/auto` 一次（只一次），不行才到 `/gate?why=expired`。`why` 有 failed、expired、busy、off。
- **`hg_say`**：給畫面看的小記號（120 秒），`linked.<哪一種>`、`link.in_use|other_browser|expired|failed`；畫面說完一句話就清掉。

- **停機**：`CLOSED=1` 時全部回 503（絕不可以 401）；自己家子網域的 OPTIONS 回 204，畫面才讀得到「升級中」。排程同一格最多 3 次、十分鐘可重搶；看門只在正式站跑。
- **搬資料**：中心沒人按過審核的寰宇會員＝`passed_by='legacy'` 照舊看得到，後台列名單；被退回一次就不再照舊。沒寫中心的職務寫上本人中心。同編號兩位時先填的拿到、另一位用系統配的並列入「重複的人」。會員中心舊通知不搬（避免手機再響一次）。
- **舊會員中心網頁的登入**只有一串 43 字（沒有「編號.」）：`findOld(web)` 用整串的雜湊找。
- **寰宇總部可以當中心選**：系統算寰宇；總部不能停用、不能併掉、名字不能和中心一樣。
- 同時是總部又是某中心審核員的人：審核範圍算總部（以前會打不開清單，用打碼資料抓到的）。
- `lines`（大量查上手的字，匯出用）：`await b.roster.lines(會員編號陣列)` → `Map<編號, { platinum, diamond }>`；找不到的人不在裡面，窗口沒回答丟 `RosterDown`。


- **舊接法 `/v1`**：沒料到的錯誤一律 503（不可以 401）；錯誤訊息保留舊的英文字；先認人再看內容；沒有 App 讀的欄位不做。細節在 `會員中心舊接法.md`。
- **行動大學跟上會員中心**（`apps/learn/src/domains/members/follow.ts`，每分鐘一次；轉送的回應帶標頭 `x-hg-news` 時馬上做一次）：
  - 名冊事件只處理 merged、split、deleted、unit；改名、登出、換職務不用做，那些每次都直接問名冊。
  - 每做完一件就記號碼；壞掉的那一件下次再來。每一步重做都不會壞；時數「加起來」的那幾句一定放同一個 batch。
  - 通知和「拿到第幾號」同一個 batch 寫，不會漏、不會發兩次。會員中心留十秒給人按復原，所以晚十秒才拿得到。
  - `follow` 那張表不進備份：倒回去會把舊通知再發一次；合併和刪除由還原自己重做一次（`ops/backup/restore.ts`）。
- **合併時兩邊都有同一筆**：怎麼合寫在每張表的登記裡（`kernel/tables.ts` 的 `both`、`apart`），不用每一區自己寫。報名留可以上課的那一筆、時數相加、天數重數。拆回時照留底還原，合併以後新增的留在原本那個帳號；「看到哪裡」拆不開，兩邊都留比較多的那一份；聊天裡已經接在一起的對話不會再分開。
- **中心合併**：名冊的每個單位帶 `was`（併進來的舊編號），行動大學拿來和「已經換好的」比，漏做、重做都會對到一樣的結果。併掉的中心網址不搬：舊網址靠 `was` 找到新的中心，課程在新中心底下重新取號，舊的轉過去。

## 動到的共用檔案
- `apps/learn/src/kernel/tables.ts`：合併規則加 `units`、`both`、`apart`、`when`；`kernel/org.ts`、`share/at.ts` 認得併掉的中心編號；`kernel/domain.ts` 加 `split`、`knowDomains`；十個區的 `tables.ts` 補登記。
- `packages/shared/src/member.ts`：`Unit` 加 `was`；`notice-types/id.ts` 四種新通知。`packages/member-kit/src/fake.ts`：`notices/list` 平常回空的。
- `tools/move/domains/chat.mjs`：`after` 加 `"id"`（它要讀名冊的中心）。
- `apps/learn/src/domains/members/tables.ts`、`apps/learn/migrations/0100_members.sql`：會員裝置、邀請點擊兩張表。
- `packages/member-kit/src/device.ts`（新）：裝置的名字，會員中心和 App 共用。`id-client.ts`：`forward` 多帶 `x-hg-via: web`。
- `apps/learn/src/kernel/{app,http}.ts`：會員中心、名冊窗口的錯誤轉成給會員看的錯誤（`centralError`）；`session.ts`：`fromHere`（寫入要是自己網站送的）；`env.ts`：`ID_URL`。
- `apps/learn/tests/world.ts`：多一個 `deps`（接真的會員中心）。
- `packages/shared/src/member.ts`：`Badge` 加 `display`（獎章要顯示多寬）。
- `packages/member-kit/src/types.ts`：`Roster` 加 `people`；事件加 `notice`、`split`。`fake.ts` 補 `people`。
- `packages/devkit/src/d1.ts`：抓「掃整張表」的規則修正兩個誤報（表名被截掉最後一個字、WITH 自己取的名字）。

## 每天的備份（做完了，`apps/id/src/backup/`）

- 怎麼用寫在 `apps/id/README.md`「備份與還原」。排程在 `backup/index.ts`：每分鐘看一眼，一次只做一件（還原 → 今天的備份 → 每月演練 → 從舊備份拿掉刪除的人）。
- **不可以照備份整個換回去的表**寫在 `backup/restore.ts` 的 `CAREFUL`：登出過的手機不可以又變成登入；停用、合併、刪除、事件這些紀錄現在的才對。還原以後由 `replay.ts` 把那之後的合併、拆回、刪除、停用、強制登出再做一次，不再通知任何人（`Who.again`）。
- 封存的舊會員中心資料庫（綁定 `OLD_ID`，帶頭上線後加）在 `backup/old.ts`；舊的每週備份（`backups/`）不動；清過的人記在 `deletions.old_at`。
- **刪除帳號的人**：當下就在檔案桶 `backup/gone/` 放一個只有編號的小檔；滿 21 天後 `scrub.ts` 打開每一份舊備份拿掉他。登記表（`tables.ts` 的 `gone`）改了，`scrub.ts` 會自動跟著變；它另外處理的幾張（名字的「夫妻合寫」、直銷權、變更紀錄、合併留底）要和 `members/state.ts` 的 `goneWork` 一起看。
- 資料庫是空的時候不備份，也不會蓋掉當天那一份（檔案還在就認回來）。人突然少三成會寄信。
- 行動大學自己的備份（`apps/learn/src/domains/ops/backup/`）還沒有「從舊備份拿掉刪除的人」，保留最久 6 個月。

## 行動大學的 members 區（伺服器做完了）

- **跟上會員中心**：`follow.ts`（每分鐘一次；轉送的回應帶 `x-hg-news` 就馬上做）、`units.ts`（中心合併）、`news.ts`（會員中心的通知放進同一份通知）。
- **復原**：會員中心每次有人改資料，回應多一個 `undo: { id: "id.batch:<批號>", label }`。畫面直接 `undoBar(r.undo, 重抓)`；`kernel/undo.ts` 的 `runUndo` 認得「種類:代號」，行動大學不用另外存一份。
- **型別只有一份**：會員中心回什麼，看 `packages/shared/src/id-api.ts`；兩邊都從這裡拿，寫錯會編不過。畫面 `import type … from "@shared/id-api.ts"`。
- **今天的待辦**（`todos.ts`）：資料審核、接回帳號、像同一個人的（一件一張）；名字是哪一位、沒按過審核的（動不動上百個，合成一張）。
- **主動提醒**（`watches.ts`）：會員帳號合併、夫妻配對、名字是哪一位。沿用舊的種類名稱（`account-merge`、`couples`、`name-merge`），以前關掉的照樣關著。
- **可能是夫妻**（`pairs.ts`、`packages/shared/src/pairs.ts`）：只看短網址 `/Award` 那個系列的上台名單，兩位兩位配。按「是」走 `/id/couples/bind`（名冊上沒有的人給 `{ name }`，會順便加進人名簿）；「不是」「單身」記在 `couple_skips`，舊的 5 筆也搬過來了。
- **同一個人不同寫法**：不另外做一頁，併進「認名字」（`/admin/names`）：每個寫法旁邊列出差一個字的人選，AI 每小時先寫建議（`names.ts`，最多用掉當天 AI 額度的三成），杜杜龍按了才接上。
- **會員裝置**（`devices.ts`）：判讀照搬舊程式到 `packages/shared/src/device.ts`；同一種一小時記一次、最多 8 種；只有超級管理員看得到。
- **邀請**（`invite.ts`）：`POST /invite/click`（只記哪一頁、當時的身分；不記是誰）、`GET /invite/mine`、`GET /invite/from/:code`（`/join/` 後面是邀請碼或邀請卡編號）。預覽卡寫「林示範 邀請你加入」。
- 後台頁的網址（登記 `pages/id.ts` 時照這個）：`/admin/people`、`/admin/people/:id`、`/admin/reviews`（`?tab=legacy`、`?tab=history`）、`/admin/claims`、`/admin/merge?a=&b=`、`/admin/names`、`/admin/couples`（`?tab=pairs`）、`/admin/roles`、`/admin/helpers`、`/admin/units`、`/admin/ranks`、`/admin/fields`、`/admin/apps`、`/admin/changes`。

## 畫面（`apps/app/src/features/account/`）

- **資料層**在 `data.ts`：讀 `/id/me/profile`、`/id/fields/list`（只讀的走 GET，要帶內容放 `?b=`，用 `idGet()`）；改完用 `took()`，畫面一律照伺服器回的那一份、自己的名片重拿、出現復原那一列。錯誤的細節用 `problemOf(e)`（哪一欄、同名的有哪幾位、編號和誰一樣）。
- **輸入**在 `inputs/`：`FieldInput` 照會員中心說的種類畫每一種欄位；選人用 `PersonInput`（打字就跳人選）、多個標籤用 `TagsInput`。會員、後台、協助窗口用同一套。
- **第一次填資料** `/me/join`：登入回來發現還沒填的直接帶去（`session/go.ts`），填好回到原本那一頁；按「報名」這種要先有基本資料的事，伺服器回 `needs_setup` 也會帶去（`watch.tsx`）。平常打開不攔，首頁三步那一張卡會提醒。填到一半存在手機七天（`join/draft.ts`）。
- **每一頁都跑的** `watch.tsx`：認邀請碼 `?r=`、記裝置（換頁和切回來都看，一小時一次）。
- 填資料、通行證兩頁不出現安裝提示；填資料頁沒有主選單（`shell/where.ts`）。
- **基本資料** `/me/settings/profile`（`profile/`）：按哪一列改哪一列；一起改才順手的併成一列（系統＋中心、國家＋縣市＋鄉鎮、學校＋科系），規則在 `rows.ts`。`?open=<欄位鍵|avatar|who|shown|links|couple|member_number>` 直接打開那個面板（通知、通行證頁會用）。公開或隱藏只管個人頁；名單、留言旁邊的獎銜和中心照樣看得到（跟以前一樣）。
- **大頭照面板只有一份** `avatar-sheet.tsx`：`children` 放在最下面（上台的人物照）。`Card.own`＝自己上傳的，登入帳號帶來的沒有這個記號。
- **獎章樣式**只有自己看得到：伺服器給的名片一律是預設那一套，畫面的 `RankBadge` 照這支手機記的換（`badges/sets.ts`，換了以後別人看到的不變）。
- **通行證**：條碼內容＝個人頁網址（`@shared/pass.ts` 的 `passUrl`），夫妻各一張（-1、-2）。系統先配的代碼（數字 0 開頭，`isAutoCode`）網址打得開，但那串數字不顯示給人看，也不拿來當邀請碼。
- **帳號與登入** `/me/settings/account`（`login/`）：拿掉登入方式、登出某一台、登出每一台都沒辦法幫他還原，所以等五秒、沒按「復原」才真的送出（`undoBar` 的 `commit`）。加一種登入方式＝`login/add` 拿到 `link` 再走平常的登入網址。個人頁平常不給搜尋引擎收錄：那一區的 `card` 要回 `index: true` 才會收（`kernel/at.ts` 的 `PageCard.index`）。
- **邀請** `/me/invite`、`/join/:code`（`invite/`）：歡迎頁就是大門那一頁上面多一塊「誰邀請你」（`features/gate/door.tsx`、`GateProps.lead`），不用多按一次。平常分享的網址不帶邀請碼，分享面板勾「讓對方與我綁定」才帶（`bind-tick.tsx`，只有事業經營者看得到，每次打開都沒勾）。邀請卡＝先幫朋友填好名字、中心、獎銜，一樣要有人按。
- **我的 App** `/me/apps`（`apps/`）：沒有設定圖示的用那個網站的 `/apple-touch-icon.png`。
- 「不是我的團隊」放在陪伴夥伴頁（`features/me/team-page.tsx`，幫手 3 做的），這裡不另外放。
- **推薦給大家**（主推清單、主推課程）：表和伺服器在行動大學的 members 區（`picks.ts`），改的面板 `profile/picks-sheet.tsx`，個人頁上的 `features/people/picks.tsx`。

## 後台「人」（`apps/app/src/features/admin/members/`，一頁一個資料夾）

- **填資料的面板自己和後台共用**：`features/account/whose.tsx` 決定存到誰身上，沒有特別包就是自己；欄位區塊 `profile/blocks.tsx`、按了開哪個面板 `profile/sheets.tsx`。
- `people/one` 和 `assist/one` 回同一種樣子（`PersonOne`），所以總部、自己中心的審核員、沒有職務的協助窗口看的是同一個畫面，差在哪幾列可以按。
- 共用：`data.ts`（`act` 做一件事、`idMore` 給 `useMore`）、`find.tsx`（從名冊選人）、`couples/pair-sheet.tsx`、`roles/role-sheet.tsx`、`changes/row.tsx`。
- 停用、強制登出、拿掉登入方式還原不了，等五秒沒按復原才送；永久刪除要打 ok。
- 每一頁手機、iPad 直橫、電腦都截過圖；「會員消費者要先審核」實際開關過。

## 這一段決定的事
- **「不是我的團隊」**：說過以後，再把同一個人（或他的配偶）填成上手會擋下來（`not_my_team`），不會又接回去。
- **每天整理**：一種一次最多 2000 筆，做不完明天再做。紀錄留 90 天，合併和改電話的舊值留 30 天。改成「訪客（無安麗會員）」、一年沒動過資料的，才清安麗資料。舊的每週備份**不會**自動刪（杜杜龍的授權寫著不刪舊備份）。
- **標準登入**：只給固定編號、名字、大頭照；轉回網址差一個字就顯示錯誤頁、不轉。外面的網站登出只登出它自己。`/logout` 要先問一次，別人放一個連結不能把會員登出。
- **長期憑證沒有到期日**（登入永遠有效），換掉的舊憑證一天後清掉；重送舊的只拒絕那一次。
- **緊急頁**只有三件事（停用、強制登出、總部職務），都可以馬上改回來；登入中的超級管理員就能用，不要求指紋。
- **介紹人的名字**打兩個字以上才提示，不把別人的名字整排列給剛註冊的人看。
