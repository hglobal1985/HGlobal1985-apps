# 會員中心（幫手 1）進度筆記

## 做到哪
1. 完成：兩個資料庫的建表檔、名冊窗口、`member-kit` 的 `roster.ts`、`unit-id.ts`。
2. 完成：登入（大門 `/go/*`、三家 callback、以前來過嗎、請人幫我接回來、通行碼、`session/*`、`login/*`、舊接法轉送 `/auth/*/start`）、README 合約、wrangler 設定、截圖看過。
3. 完成（帶頭的指示插隊先做）：行動大學的登入 `apps/learn/src/domains/session`（go 整頁跳轉、keep 放 Cookie／登出／換新／主畫面圖示、ways 大門畫哪幾顆）、`/api/v3/id/*` 轉送（`domains/members/routes.ts`）。測試接的是真的會員中心程式（`apps/learn/tests/central.ts`）。
4. 現在：會員資料寫入（順序：`lib/changes.ts`＋欄位定義與規則 → 我的資料、第一次填、頭像、編號、公開隱藏 → 審核 → 夫妻、上手、認名字 → 職務、組織、獎銜與獎章 → 後台「人」 → 協助、邀請卡、通行證、社群、詞庫、自訂欄位、App 登記、共用功能、設定、通知）。
5. 之後：`/v1` 相容與排程 → 搬家 `tools/move/domains/id.mjs` → learn 的 `domains/members`（每分鐘讀名冊事件）和畫面 `apps/app/src/features/{account,pass,people-admin}`。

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

## 動到的共用檔案
- `packages/member-kit/src/device.ts`（新）：裝置的名字，會員中心和 App 共用。`id-client.ts`：`forward` 多帶 `x-hg-via: web`。
- `apps/learn/src/kernel/{app,http}.ts`：會員中心、名冊窗口的錯誤轉成給會員看的錯誤（`centralError`）；`session.ts`：`fromHere`（寫入要是自己網站送的）；`env.ts`：`ID_URL`。
- `apps/learn/tests/world.ts`：多一個 `deps`（接真的會員中心）。
- `packages/shared/src/member.ts`：`Badge` 加 `display`（獎章要顯示多寬）。
- `packages/member-kit/src/types.ts`：`Roster` 加 `people`；事件加 `notice`、`split`。`fake.ts` 補 `people`。
- `packages/devkit/src/d1.ts`：抓「掃整張表」的規則修正兩個誤報（表名被截掉最後一個字、WITH 自己取的名字）。
