# 看（幫手 2）進度筆記

## 做到哪
1. 短影音舞台 `apps/app/stage`：三種播放器、滑動、按鈕、穿插頁、平板與電腦版面都能用（示範資料）。
2. 伺服器先畫的殼 `apps/learn/src/shell`：`reelPage`、`framePage`、`guidePage`、`upgradingPage`、`offlinePage`、`pageHeaders` 介面定了。內建瀏覽器那一頁目前只有按鈕，花園還沒搬。
3. 進行中：舞台補細節與測試 → 量速度 → 離線程式 → App 接手 → 花園。

## 給帶頭的：怎麼接
- 打包：`buildStage({ out, v, app: { js, css } })`（`apps/app/stage/build.mjs`）→ `out/_hg/*`（一年快取）、`out/shell.json`（就是 `ShellAssets`）。
- 短影音頁：`reelPage({ feed, who, boot, assets, meta, ua, lost?, unread? })`；`who` 用 `whoOf(boot)`。`feed` 是 `null` 時舞台自己去抓。
- 其他頁：`framePage({ who, boot, assets, meta, ua, tab, title?, sub?, back?, skeleton?, unread? })`；沒給的照網址判斷。
- 內建瀏覽器：`wantsGuide(path, ua, cookie)` 是真的就回 `guidePage({ meta, assets })`，檔頭用 `pageHeaders(assets, "guide")`。
- 停機、出錯：`upgradingPage()`，狀態碼 503、加 `retry-after: 180`。
- 每一頁都加 `pageHeaders(assets)`：只有打包出來的那幾段程式准許執行（`hashes`），網頁裡不可以再多寫 `<script>`。
- 外框是 `#hg-frame`，App 畫好第一頁由 `firstPaint()`（`apps/app/src/shell/start.web.ts`）拿掉。
- `app.pages`（打包產生）：外框頁會先叫瀏覽器下載這一頁的程式檔。

## 決定過什麼
- **畫面函式** `stage/view/*` 伺服器和手機共用：不用 DOM、不用 enum，網址和文字一律先過 `esc()`、`url()`。
- **版面記號**由開頭小程式 `run/head.ts` 放在 `<html>`：`w` 橫著的版面、`s` 分頁列在左邊、`d` 深色；`--tx`、`--ui`、`--sp` 是字、按鈕、間距的倍數，和 App 用同一支 `fitOf`。
- **YouTube** 正中間的暫停圖示每次開始播會出現 3.9 秒、關不掉，用自己的圓鈕蓋住。
- **iPhone** 沿用同一個 YouTube 播放器換影片，聲音的許可才留得住；其他手機每支開新的。
- **播完**：`feed.loops` 決定播幾輪自動換下一支，沒寫＝1（杜杜龍 2026-12-22 第 26 項），0＝一直重播。

## 動到的共用檔案
- `packages/shared/src/stage.ts`：行為紀錄多 `view`、`open`；舞台多 `talk`、`badge`、`refresh`；`ReelFeed.loops`、`ReelMe`、`identity(who, me)`。
- `.gitignore`：示範影片和打包結果不進程式庫。
