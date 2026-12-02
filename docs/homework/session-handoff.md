# 寰宇繳作業系統：新帳號／新對話交接（2026-12-02）

> 給接手的 AI：先讀 `CLAUDE.md`（永久規則）→ `docs/session-handoff.md`（杜杜龍的合作習慣）→ 本檔 → `docs/rules/homework-app.md`（本 App 全部規則，最新在最後）→ `docs/homework/ada-city.md`、`farm-design.md`、`spec.md`。杜杜龍是程式小白：台灣繁體中文、白話、先講結果。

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
