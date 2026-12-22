# 杜杜龍規則：其他

> 從 CLAUDE.md 原文搬來，內容一字未改（2026-11-22 瘦身）。動到這個領域的功能前請先讀；規則依時間順序，後面的條目常會「取代」前面的。

- **Mux 匯入只有超級管理員能看到與使用**（杜杜龍 2026-11-16）：前後端都擋（`allowMux`／`requireSuperAdmin`）。
- **短網址設定頁每個分組標題右邊顯示（總數）（杜杜龍 2026-12-06）**：中心／分類／系列三組的標題右側、收合箭頭左邊，顯示括弧總計數量（例：系列短網址 （15））；用 `Section` 的 `action`。
- **App 圖示＝書本幼苗（杜杜龍 2026-12-09，取代綠色學士帽）**：原圖是杜杜龍提供的 `learn_app_icon_book_sprout_no_bg.avif`（綠色圓角方塊、打開的書長出發光幼苗）。兩種版本：①**圓角透明版**（瀏覽器分頁與網頁安裝的一般圖示）：`apps/mobile/public/icon-192.png`、`icon-512.png`、`favicon-32.png`、`assets/favicon.png`；②**滿版版**（往內裁掉外圈亮邊、四角補深綠 `#00481A`，給會自己套圓角的系統用）：`public/apple-touch-icon.png`（iPhone 加到主畫面）、`public/icon-maskable-512.png`（安卓網頁安裝）、`assets/icon.png`（原生 App）；安卓原生自適應圖示 `assets/adaptive-icon.png`＝滿版版縮到 80% 置中，背景色 `app.json` 的 `adaptiveIcon.backgroundColor` 改成 `#00481A`。分享預覽沒有封面時用的 `icon-512.png` 也一起換了。App 內左上角的品牌 logo（`assets/logo.png`）與啟動畫面不在這次範圍。日後換圖示要一次換齊以上所有檔案。
- **安裝到手機桌面的名稱＝「寰宇大學」（杜杜龍 2026-12-09）**：只改桌面名稱：`apps/mobile/public/manifest.webmanifest` 的 `name`／`short_name`（Android 加入主畫面、安裝提示）、`apps/launch/scripts/embed-static.mjs` 的 `apple-mobile-web-app-title`（iPhone 加入主畫面）、`apps/mobile/app.json` 的 `expo.name`（原生 App 桌面名稱）。**其他地方一律仍是「寰宇行動大學」**：網頁分頁標題（`expo.web.name`）、LINE／Facebook 預覽卡（`og.ts`、og meta）、manifest 的 description、畫面上的文字都不改。已經加到桌面的人要刪掉重新加入才會換名。

## 問題回報功能已永久移除（杜杜龍 2026-12-22）
- 杜杜龍：「移除回報系統、所有頁面左下角的三角形回報按鈕，功能全部移除，包含後台設定管理頁面」。前端、後端網址、後台頁、功能開關、通知種類、畫面出錯與網頁打不開時的回報鈕、LINE 錯誤自動送後台，全部拿掉，不要再做回來。
- 前台當機仍會自動寫進伺服器紀錄（`lib/error-report.ts`，會員看不到、不打擾）。
- 資料表 `feedback_reports`、`feedback_watchers` 與舊截圖錄音還留著（5 筆），刪了救不回來，要杜杜龍同意才刪。
