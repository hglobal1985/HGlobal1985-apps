# 會員中心（幫手 1）進度筆記

## 做到哪
1. 完成：兩個資料庫的建表檔、名冊窗口、`member-kit` 的 `roster.ts`、`unit-id.ts`。
2. 完成：登入（大門 `/go/*`、三家 callback、以前來過嗎、請人幫我接回來、通行碼、`session/*`、`login/*`、舊接法轉送 `/auth/*/start`）。還差：README、wrangler 設定、截圖。
3. 之後：會員資料寫入 → `/v1` 相容與排程 → 搬家 `tools/move/domains/id.mjs` → 本機伺服器 → learn 的 `domains/session`、`domains/members` 和畫面 `apps/app/src/features/{account,pass,people-admin}`。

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

## 動到的共用檔案
- `packages/shared/src/member.ts`：`Badge` 加 `display`（獎章要顯示多寬）。
- `packages/member-kit/src/types.ts`：`Roster` 加 `people`；事件加 `notice`、`split`。`fake.ts` 補 `people`。
- `packages/devkit/src/d1.ts`：抓「掃整張表」的規則修正兩個誤報（表名被截掉最後一個字、WITH 自己取的名字）。
