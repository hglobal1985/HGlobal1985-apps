# 共用元件＋App 骨架＋「6 走」（幫手 3）進度筆記

## 做到哪
1. 完成：`packages/kit`（資料、登入、返回鍵、主題、聲音、約七十個元件、十六個佈景插座、`README.md`）。
2. 完成：`apps/app` 骨架（五個分頁、換頁、電腦左欄、大門、設定頁、管理中心外框、短網址、`/dev/kit` 展示頁、打包、`npm run size -w @hg/app` 看誰佔空間）。第一次下載 213 KB（上限 220）。
3. 完成：`npm run check:new`（七個套件的型別和測試、語法檢查、自己的規矩 `scripts/rules-new.mjs`）。
4. 進行中：接「6 走」——首頁、找課、搜尋、中心、課表、報名、清單、相簿、食譜、我的、成就、排行榜（清單 `docs/new/list/6-走.md`、筆記 `筆記-6.md`，資料表 0600～0699）。
5. 之後：缺的元件（頁首捲動縮起、快速捲動誤點、按住拖曳排序、長按多選、左滑更多、貼鍵盤的儲存列…）、三首背景音樂、慶祝動畫磨細、`docs/rules/ui-templates.md` 補檔案位置、`0-帶頭.md` 打勾。

## 決定過什麼
- **匯入寫法**：畫面一律 `import { Button } from "@kit/ui"`。打包時 `apps/app/babel.config.js` 會改寫成直接拿那一個檔（`scripts/barrel.cjs`，TanStack Query 和 expo-router 也一樣）。
- **網頁版替身**：expo-router、react-native-web 用不到的大檔案換成小替身（`apps/app/scripts/web-lite.cjs`）；套件升級後檔案搬家，`check:new` 會說。
- **圖示**：全部內嵌 SVG；第一包只有四十幾個常用的，其他「有用到的」打包時自動掃描成另一包。
- **返回鍵**：全站只有 `packages/kit/src/layers` 接 `popstate`、`BackHandler`。
- **換頁**：根是一疊頁，五個分頁在 `(tabs)`。切分頁＝先收掉上面的頁再換；返回＝上一個看的分頁；被蓋住的頁用 `Activity` 藏起來（最多留 8 頁）。
- **先改畫面再送出**：畫面＝伺服器說的＋還在路上的改動（`data/pending.ts` 的帳本），失敗只退那一個。
- **清單分頁格式**：伺服器回 `{ items, next }`，下一頁帶 `?after=next`（`useMore`）。
- **登入**：`unknown`、`unsure` 都不畫「請登入」。舊憑證換新遇到 401 就記住不再試，但不清掉舊的。登入方式的順序照伺服器，上次用的排第一。
- **字的大小**：一般最多 150%，開「簡單畫面」最多 220%；自己調的和手機的字體取大的（`theme/fit.ts`，舞台那邊用同一支）。字很大時 `Text` 的 `lines` 兩行以上自動多給兩行；固定格子裡的短字用 `fitLine` 縮小，不出現「…」。
- **不能震動的裝置**：開關照樣看得到，灰色加原因。

## 動到的共用檔案（不是我建立的）
- `packages/shared/src/pages/def.ts`：加選填的 `icon`。
- `apps/app/stage/view/{frame,stage,css,icons}.ts`、`stage/tests/view.test.ts`、`stage/run/head.ts`：標誌改用 `/mark.webp`、字體規則同一支。
- `apps/learn/src/shell/files.ts`：本機每次讀最新的 `shell.json`，重新打包不用重開伺服器。
- `eslint.config.mjs`：新資料夾的 `useEffect` 依賴要寫齊。

## 2026-12-26 暫停時做到哪（省額度，等帶頭的叫再繼續）
- 第一次下載 219 → 200.5 KB（web-lite 替身、one-copy 外掛、slim 換句子）；已提交。
- 分頁和管理中心被別的頁蓋住時不再重來（`apps/app/src/shell/pages.web.tsx` 的 NEST／Covered）；切分頁先退回分頁那一筆再換（`toBase`）；系列只有一門課時，課程頁返回去找課（`CoursePage.up`）。
- 還沒跑：併入 w/lead 後的整套檢查、管理中心被蓋住再退回、tap.mjs。
- 下一步：併入 w/lead → 整套檢查 → 後台八頁，從課表 `schedules` 開始 → `docs/new/list/6-走.md` 打勾。
