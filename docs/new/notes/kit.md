# 共用元件＋App 骨架（幫手 3）進度筆記

## 做到哪
1. 完成（第一版）：`packages/kit` 的資料、登入、返回鍵、主題、聲音、約七十個元件、十六個佈景插座、`README.md`。型別、測試都過，還沒全部截圖看過。
2. 進行中：`apps/app` 骨架在本機打開。

## 決定過什麼
- **匯入寫法**：畫面一律 `import { Button } from "@kit/ui"`。打包時 `apps/app/babel.config.js` 會改寫成直接拿那一個檔，不會把全部元件拉進第一包。
- **圖示**：935 個 Ionicons＋1026 個 Phosphor 都可以用（打錯名稱型別檢查會說），放在 `packages/kit/assets/icons.json`。第一包只有 40 個常用的，其他「有用到的」打包時自動掃描成另一包，第一次用到才下載。
- **返回鍵**：全站只有 `packages/kit/src/layers` 接 `popstate`、`BackHandler`。面板打開時多放一筆瀏覽紀錄，關掉時退回來。
- **先改畫面再送出**：畫面＝伺服器說的＋還在路上的改動（`data/pending.ts` 的帳本），失敗只退那一個。
- **清單分頁格式**：伺服器回 `{ items, next }`，下一頁帶 `?after=next`（`useMore`）。
- **登入**：開機資料 `window.__BOOT__`（`packages/shared/src/boot.ts`）；`unknown`、`unsure` 都不畫「請登入」。伺服器回應的 `x-hg-who` 和畫面上的人不一樣（別的分頁換帳號）就重新確認。
- **登出**：`POST /api/v3/session/end`（要請幫手 1 照這個名稱做，或告訴我改）。
- **復原**：伺服器的 `undoable()` 回 `{ undo: { id, label } }`，前台 `undoBar(undo, () => refresh(…))`。
- **佈景**：十六個插座在 `packages/kit/src/skin/types.ts`，每一塊壞掉自動換成經典校園的。

## 動到的共用檔案
- 無（只新增 `packages/kit`、`apps/app` 自己的檔案）。
