# 寰宇點餐系統 hglobal-join（杜杜龍 2026-12-16）

從舊版「單一 HTML＋Google Apps Script＋Google 試算表」（`starry-phd/amway` 的 `dinner_order_form.html`、`dinner_order_apps_script.gs`、`dinner_order_close_addon.gs`）完整移植。**第一個「輕量網頁版 App」**（做法見 `docs/old-rules/new-app.md`「輕量網頁版 App」）。

## 架構決定（杜杜龍 2026-12-16 已同意）
- 放在本專案 `apps/hglobal-join`（套件 `@hglobal-join/api`）：一個 Worker `hglobal-join`＝API＋網頁；D1 `hglobal-join`（亞太區）。網址 **`join.hglobal1985.com`**（杜杜龍 2026-12-16 改用；舊網址 `hglobal-join.hglobal1985.com` 同日依杜杜龍指示刪除，不再提供），測試網址 `hglobal-join.hglobal1985-static.workers.dev`。
- 不用 Expo、不用 `packages/ui`；網頁是 `src/web/` 的原生 HTML／CSS／JS，`scripts/build-web.mjs` 內嵌成三個頁面（點餐 `order`、活動管理 `admin`、登入回傳 `done`）。點餐頁約 71KB（壓縮後約 20KB）。
- 顏色字級照設計規範 2.0（綠色標題列、選中淡綠底），版面與操作照舊版杜杜龍確認的樣子。
- 速度：`/`、`/e/<代號>` 由伺服器把活動＋所有點餐塞進網頁（`window.__BOOT`），立即顯示；本機 localStorage 也存一份；寫入動作先顯示在畫面上再等伺服器。

## 網址
- `/` 首頁＝沒隱藏的活動中「開始時間」最晚的那一場；`/e/<代號>` 指定活動；`/admin` 活動管理；`/auth/done` 中央登入回傳。
- API（`src/api.ts`）：`GET /api/events/:id`、`POST /api/events/:id/orders`、`PATCH|DELETE /api/orders/:id`、`POST /api/orders/restore`、`POST /api/events/:id/clear`（管理員）、`PUT /api/events/:id/status`（管理員，關閉／開放＋公告）、`GET /api/me`、`POST /api/claim`、`/api/admin/events`（GET／POST、`/:id` PUT／DELETE）、`POST /api/central/webhook`、`GET /api/version`（回 sha）。寫入動作都回傳整場最新狀態。

## 資料表（`migrations/0001_init.sql`）
- `events`：代號、標題、`config`（JSON：日期文字、地點、地址、交通、服務費比例、菜單〔名稱、括弧備註、價格、子選項標題與選項〕、升級套餐〔開關、加價、問題、說明、標籤、飲品標題、飲品〕；格式與整理在 `src/event.ts`）、關閉、公告、開始時間、不在首頁、刪除時間。示範活動 `pgc-1215`＝舊版 12/15 那一場。
- `orders`：綁活動；裝置編號、會員編號（可空）、姓名、介紹人（勾「無」存「無」）、餐點編號與名稱（不含括弧備註）、價格、子選項、升級、升級加價、飲品、服務費、合計、建立／修改時間、刪除時間（刪除與清空只做記號，15 分鐘內可復原；畫面上顯示 10 分鐘）。
- **金額一律由伺服器算**（`checkOrder`）：餐點＋升級，服務費四捨五入；不信任前台送來的價格。

## 身分
- **不登入也能點餐**：裝置編號（前台產生，localStorage `hj.device`＋cookie `hj_dev`，請求帶 `x-hj-device`）認「自己的點餐」。公開資料不含裝置與會員編號。
- **中央會員**：在任何寰宇 App 登入過就自動登入（共用登入整頁導向；沒登入時一天最多問一次，速度優先）、永久有效。登入後 `POST /api/claim` 把這台裝置之前點的歸到會員名下，換手機也看得到；姓名欄空白時自動帶中央本名（可改）。登入憑證鍵名 `hglobal-join.*`（**不可改**）。
- **管理員（杜杜龍 2026-12-16：管理員一律在 App 內用邀請網址新增，不靠 Cloudflare 變數）**：
  - 誰是管理員：管理員名單（D1 `admins`：會員編號、加入當下的本名、加入時間、加入者）裡的人，以及中央超級管理員（讀本人職務 `GET /v1/eligibility/context` 的 roles 含 `super_admin`，和行動大學同一做法；2026-12-16 修正：原本只靠 handoff 判斷，杜杜龍已登入卻被當成不是管理員。不在名單內，永遠是管理員，刪不掉）。`ADMIN_SUBS` 變數只保留當緊急備用，文件與畫面都不再要求設定。舊版密碼 122 已移除。
  - 活動管理頁 `/admin` 下方「管理員名單」：列出名單內的管理員（姓名、加入日期），可刪除（先跳確認面板；刪自己也可以，會提醒）。名單內的管理員與超級管理員都能邀請與刪除。
  - 「＋ 邀請管理員」：產生 24 小時有效、只能一人使用的邀請網址 `/admin-invite/<代碼>`（D1 `admin_invites`），用系統分享選單或複製傳 LINE。對方打開：沒登入先「用寰宇會員登入」（回來還是這頁），登入後按「接受」即加入名單；用過或過期顯示「請向邀請人要新的網址」。兩人同時按只有一人成功。
  - API：`GET /api/admin/admins`、`DELETE /api/admin/admins/:sub`、`POST /api/admin/invites`、`GET /api/admin-invite/:code`、`POST /api/admin-invite/:code/accept`。中央 webhook `member.deleted` 也會把人從名單移除。測試在 `tests/api.test.ts`（本機 `DEV_LOGIN` 時 `dev:admin*` 當名單外管理員、`dev:super*` 當超級管理員）。

## 功能（全部照舊版）
- 點餐：姓名、介紹人（或勾「無」）、選餐（括弧備註只在選擇區顯示）、有子選項的餐點選了才在該列正下方縮排出現選項（三杯杏鮑菇的高湯：葷／純素）、升級套餐後出現飲品兩欄（「熱」開頭紅字、「冰」開頭藍字）、小計＋服務費＝合計一行、送出時未填欄位捲過去並紅框閃爍。
- 顯示：標題列永遠置頂、標題與日期強制一行（`data-fit` 自動縮字）、餐點名稱同組縮成同字級（`data-fit-group`）、「恭喜點餐完成」（有自己的訂單才出現在最上方、不顯示介紹人與時間）、「大家都點什麼？」（每人一行、最新在上、點餐日期時間、介紹人「無」不寫、第二行標籤：套餐／飲品／子選項）、地址交通預設收起、各餐點份數與子選項／飲品統計、頁尾「點餐系統設計：杜杜龍」。
- 操作：自己的可編輯（精簡面板，出現在點的那一列附近）與刪除（先確認）；管理員（齒輪）可編輯刪除所有人、複製明細、清空全部（兩次確認，第二次輸入 ok）、管理活動；刪除與清空後 10 分鐘內底部「復原列」可復原（可連續多筆）。關閉點餐（輸入 ok）：表單隱藏、最上方大字公告（可換行），可改公告或重新開放；關閉後一般人不能新增修改刪除復原（伺服器擋）。
- 上一頁／返回手勢：視窗＝關閉視窗（編輯有修改先問儲存／放棄／繼續編輯）；點餐表單填到一半＝問「送出／放棄／繼續填寫」；活動管理編輯頁有修改＝問「儲存／放棄／繼續編輯」。
- 活動管理（`/admin`）：清單、新增、編輯、以某場為範本新增、刪除（輸入 ok）。

## 中央串接狀態
- 2026-12-16 開工時 `https://id.hglobal1985.com/handoff/hglobal-join` 回「Unknown app」（還沒登記），先照繳作業系統的串接方式做好；`src/central.ts` 的 `INTEGRATED_VERSION = "pending"`。**杜杜龍在中央登記後**：重新讀串接指令補差異、改版本號；登記內容＝App 代號 `hglobal-join`、網頁版來源 `https://join.hglobal1985.com`（2026-12-16 起的正式網址，要請杜杜龍在中央加上；舊的 `https://hglobal-join.hglobal1985.com` 可從中央移除）與 `https://hglobal-join.hglobal1985-static.workers.dev`（不需要手機回傳網址）。
- 尚未做（可選）：舊 Google 試算表的「貼上 CSV 匯入」、中央 App 狀態檢查（paused／killed）。

## 部署
- `npm run deploy -w @hglobal-join/api`（`scripts/safe-deploy.mjs`，共用 `guard.mjs`：打包網頁 → 套用 migration → 部署並寫入 GIT_SHA）；全自動，不必先問。測試 `npm test -w @hglobal-join/api`；本機 `npm run dev -w @hglobal-join/api`（先 `wrangler d1 migrations apply hglobal-join --local`，加 `--var DEV_LOGIN:on` 可用 `Bearer dev:<會員編號>` 測）。

## 會員中心沒有回答＝暫時不知道（2026-12-23，串接指令 2026-12-23.1 第 92 項）
- 規則正本在 member-central.md。`src/central.ts`：`CentralBusy`（問不到）、`TokenExpired`（401，換憑證）、`isAdmin(..., live)`；管理動作一定要當場問到，問不到回 503、`Retry-After: 2`，不說「沒有權限」。
- 網頁：`HJAuth.send` 自動照秒數重問；只有 401 `invalid_refresh` 才登出；`/me` 回 `unsure` 時保留管理按鈕再問。
- `INTEGRATED_VERSION` 仍是 `pending`（其他檢查項目還沒補）。測試 `tests/central-unknown.test.ts`。
