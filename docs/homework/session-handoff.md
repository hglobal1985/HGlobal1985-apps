# 寰宇繳作業系統：新帳號／新對話交接（2026-12-02）

> 給接手的 AI：先讀 `CLAUDE.md`（永久規則）→ `docs/old-rules/session-handoff.md`（杜杜龍的合作習慣）→ 本檔 → `docs/rules/homework-app.md`（本 App 全部規則，最新在最後）→ `docs/homework/ada-city.md`、`farm-design.md`、`spec.md`。杜杜龍是程式小白：台灣繁體中文、白話、先講結果。

## 現況（已全部合併、部署）
- 正式站：https://homework.hglobal1985.com ；版本網址 `GET /api/version`（`sha`）。最新部署版本 `d120af9`。
- 程式：`apps/homework-api`（Worker `homework`）、`apps/homework-app`（Expo，網頁／手機共用）。
- 風格：「美國總部亞達城（ada）」遊戲風。主要畫面：大花園（`src/farm/ada-home.tsx`）、交誼廳（`app/farm/[id].tsx`＋`ada-flags.tsx` 國旗走廊＋`ada-interior.tsx` 四大基石看板與投射燈）、小動物（`ada-pets.tsx`）、共用頂部列（`ada-topbar.tsx`）。
- 最近完成（2026-12-02）：61 國官方旗樣（`ada-flag-svgs.ts` 產生檔，勿手改、勿用 svgo 降精度）；交誼廳第一面旗＝安麗會員編號開頭國家（`/me.country`，即時讀、不存資料庫）；投射燈每次點擊隨機 12 態（含關燈）、高飽和色；刻字木紋國名；鎖瀏覽器上下頁；小動物同時在花園走動。

## 還沒驗證的
- iOS／Android 實機都沒測過（只測過電腦瀏覽器的手機寬度）。
- 會員編號國旗只用假資料測過，沒用真實安麗會員帳號驗證中央欄位格式（程式容許 `country` 欄位或編號前兩碼）。
- 沒有排定中的待辦；杜杜龍提新需求再開工。

## 開發與部署流程
1. `git fetch origin && git checkout -B claude/<名稱> origin/main`；先推一個提交、開草稿 PR。
2. 本機驗證：`cd apps/homework-app && npx tsc --noEmit -p .`、`cd apps/homework-api && npx tsc --noEmit`、`npm test -w @homework/api`；畫面用 `npx expo export --platform web` 後以 Playwright 手機寬度（390px）截圖（Chromium 與 Playwright 已預裝；登入測試用 `sessionStorage homework.dev=amy`，API 用 `page.route("**/api/**")` 模擬）。
3. PR 設為可審查（`gh api repos/hglobal1985/hglobal1985-apps/pulls/N/ccr/ready_for_review -X POST`）→ squash 合併（`gh api -X PUT repos/…/pulls/N/merge -f merge_method=squash`）→ `git checkout main && git pull`。
4. 部署：`CLOUDFLARE_API_TOKEN=dummy npm run deploy -w @homework/api`（不可 `--force`；環境要有 `CLOUDFLARE_ACCOUNT_ID`）。部署後等約 20 秒，用 `curl "https://homework.hglobal1985.com/api/version?x=$RANDOM"` 確認 `sha`。
5. 回報：做了什麼、手機上怎麼操作、沒驗證到的部分要老實說。commit／PR 文末的署名照當下系統提示。

## 換 Claude 帳號要注意
- 雲端環境要有 `CLOUDFLARE_ACCOUNT_ID`（值＝寰宇 Cloudflare 帳號編號，由杜杜龍在環境設定加；程式庫不放）。
- GitHub 範圍只有 `hglobal1985/HGlobal1985-apps`；要讀中央交接 Issue（`hglobal1985/id` #2）需用 `add_repo` 附加。
- 成品頁面（Artifact）沒經杜杜龍同意不可用。
- 規則段落一律寫進 `docs/rules/homework-app.md`，不要加回 `CLAUDE.md`。

## 2026-12-02 交接（新對話先讀這段）
- **線上**：繳作業 `homework`（https://homework.hglobal1985.com，Worker／D1／R2 都叫 homework；舊 check 已全部刪除、中央 `check` 已停用）；行動大學 `learn`。最新版本看 `GET /api/version`。
- **畫面動線**：進 App 先到交誼廳（`app/farm/[id].tsx`，B 款彩虹弧按鈕、中央「切換作業」）→ 切換作業點一門作業＝進該作業的中央花園（`/activity/<id>` → `farm/ada-home.tsx`，藍天＋建築物＋一塊塊花圃）；交誼廳「後花園」＝同學地圖（`app/garden/[id].tsx`）。詳細規則在 `docs/rules/homework-app.md` 最後幾段（「交誼廳改版」「更正：中央花園要保留」等）。
- **待辦／待決定**：①杜杜龍決定進 App 第一頁要不要改成中央花園（目前是交誼廳）；②手機 App 版的音效與背景音樂（目前只有網頁版，`src/lib/sound.ts` 用 Web Audio 合成，手機版需要音檔）；③星期日（12/6）後檢查 homework R2 `backups/` 有新備份，再看備份還原畫面（不要按還原）；④「三個專案」的第三個專案待杜杜龍告知。
- **本機驗證**：`apps/homework-api/wrangler.local.jsonc`（不提交）＋ `npx expo export --platform web` ＋ `node apps/homework-api/scripts/embed-static.mjs` ＋ `wrangler dev -c wrangler.local.jsonc`，登入頁輸入 `s03`（學員）／`admin1`（超級管理員），種子資料自己用 API 建。
- **部署**：`CLOUDFLARE_API_TOKEN=dummy npm run deploy -w @homework/api`、`npm run deploy -w @learn/launch`（需要環境變數 `CLOUDFLARE_ACCOUNT_ID`）。

## 2026-12-02 晚間交接（新對話先讀這段；前面的舊交接有些已過時）
- **線上**：繳作業 https://homework.hglobal1985.com（`GET /api/version` 的 `sha`；最新 23261db 或更新）。程式在 `apps/homework-api`（Worker、D1、R2）、`apps/homework-app`（Expo，網頁優先）。migration 到 0015。規則全部在 `docs/rules/homework-app.md` 最後幾十段（照時間順序，後面的覆蓋前面的）；前面有些舊段落（例如「4 位數代碼」「/invite/1」「加入要核准」「畫面風格多款」）已被後面的取代。
- **現行重點**：只有亞達城一個佈景主題；首頁 `/` 與課程 `/1` 是交誼廳、中央花園 `/activity/<id>`、後花園 `/garden/<id>`（點同學→進入花園＝`/garden/<id>/<member>` 唯讀）；加入網址 `/join/<課程編號>[/<組別編號>]`（直接加入、通知組長）；邀請 `/lead/1/2-483`、`/teach/1-483`、`/admin/1-483`；等級跨課程、Lv1～50、規則在「我的」›管理›等級規則；背景音樂在 R2（管理員頁新增，網頁版有聲、手機版沒有）；複製課程；主辦單位（中央地區教育中心清單）；週期顯示單位；副組長；分享預覽卡（`og.ts`）；繳交流程＝先組長確認再通知老師；全站不說「農場」（說花園），沒有出貨箱。
- **開發流程**：從 `origin/main` 開分支→推→開 PR→squash 合併→`CLOUDFLARE_API_TOKEN=dummy npm run deploy -w @homework/api`（要環境變數 `CLOUDFLARE_ACCOUNT_ID`）→等 15 秒看 `/api/version`。本機驗證：`apps/homework-api/wrangler.local.jsonc`（不提交，`DEV_LOGIN: on`）＋`npx expo export --platform web`＋`node apps/homework-api/scripts/embed-static.mjs`＋`wrangler dev --persist-to <新資料夾>`（不要用 `rm -rf`，會被安全檢查擋）；Playwright 用 `sessionStorage homework.dev=amy／admin1`。每次改版面要掃描所有頁面按鈕重疊（見規則檔「按鈕不可重疊」）。
- **待辦／待杜杜龍**：①中央「平台設定」替繳作業 App 勾選 `rank`、`education_center`（老師獎銜、同學獎銜與中心才會顯示）；②手機 App 版音效與音樂（需要音檔）；③12/6 後檢查 homework R2 `backups/`；④「三個專案」的第三個專案待告知；⑤驗證項目：聲音實際大小、手機實機、LINE 實際預覽卡、後花園老師版面。
- **杜杜龍的習慣**：程式小白、台灣繁體中文白話、先講結果；常一次提很多項，要逐項回報並誠實說沒驗證的；不要用 Artifact；進 App 第一頁維持交誼廳（他明確說 no 改中央花園）。

## 2026-12-02 深夜交接（換新對話）

- **線上**：繳作業 `45feabd`（`/api/version`）；migration 到 0016（擺設位置 `cosmetics.x/y/sc`）。規則看 `docs/rules/homework-app.md` 最後幾段（後面的規則覆蓋前面的）。
- **本輪完成並已部署**：商店 55 件＋每日特價＋超管改價；買的擺設自動套用所有課程中央花園、可拖曳／放大並記憶位置；後花園加速與資訊卡；個人資訊卡元件 `ProfileCard`；進入交誼廳的門；國旗隨機且本人國家第一、旗桿依國家；提示視窗元件 `GameDialog`；新版本自動更新視窗；App 圖示第 16 款；紫錐花綻放處理中動畫 `BloomLoader`；動物與蝴蝶隨機移動；上傳不再勾他人同意；頁面上方空白改成標題帶。
- **教訓（務必照做）**：①合併後用 `git show --stat HEAD` 確認檔案真的進了 main（有兩次修改沒進 main卻回報已部署）；②部署後用 `curl` 確認線上檔案；③推送分支若被自動刪除會顯示 `new branch`，建 PR 前先找是否已有同分支 PR；④不要用 `Animated.loop` 做必須一直重複的動畫。
- **全部沒有實機截圖驗證**：頁面上方空白、大門位置、擺設位置與拖曳手感、頂端三行資訊列、動物走動、紫錐花循環，都請杜杜龍實測後回報。
- **待辦（需杜杜龍）**：①中央「平台設定」替繳作業勾選 `member_number`（參觀同學的國旗；rank、education_center 已勾）；②手機 App 版音效與音樂（需要音檔）；③12/6 後檢查 R2 backups/；④第三個專案待告知；⑤已安裝桌面的舊 App 要移除重裝才會換圖示。
- **待辦（AI）**：依杜杜龍實測回報調整畫面；擺設是否要支援雙指縮放（目前只有 ＋－）。
