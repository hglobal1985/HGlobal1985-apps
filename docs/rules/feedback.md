# 杜杜龍規則：問題回報（2026-12-15）

測試開發期間，讓會員在任何一頁立刻回報問題或建議；正式上線後可以一鍵拿掉。

## 會員這邊
- **左下角小圓鈕「回報」**（杜杜龍指定左下角；右下角留給「回到頁首」與＋）：`features/feedback/feedback-button.tsx`，放在 `app/_layout.tsx` 的頁面區，每一頁都有、在底部選單上方。只有**登入會員**看得到；訪客、檢視身份時不顯示。
- 按下去：先在背景截下目前畫面（`capture.ts`，html2canvas，用到才下載；最多等 8 秒，失敗就不附圖），再打開回報面板。**截圖不顯示給會員看**（杜杜龍：節省版面，只在背景存檔傳送），也沒有塗抹標註。
- 面板（`feedback-sheet.tsx`，`EditSheet`：取消在左、送出在右，上一頁會攔）：類型兩種「**異常回報**｜**功能建議**」（各有小圖示；左下角回報鈕的圖示是三角形驚嘆號 `warning-outline`，杜杜龍 2026-12-15 從圓形改三角形）（錯誤與異常合併成「問題」，不用蟲的圖示）→ 說明（選填）→「按這裡用說的」錄音（最長 60 秒）。
- **錄音原樣保存**（杜杜龍：避免文字辨識錯誤）＋伺服器收到後自動轉成文字（Workers AI Whisper）。不在前端同時開語音辨識（Android 同時用兩個麥克風會失敗）。
- 自動附上：頁面路徑、畫面與螢幕大小、瀏覽器、版本、至尊／超派模式、是不是預覽版、有沒有加到主畫面。不含任何 Amway 資料。
- 一位會員一天最多 30 筆；截圖、錄音各 4MB 以內。

- **回報鈕第一個出現（杜杜龍 2026-12-15：頁面出不來的錯誤也要能回報）**：不等伺服器。功能開關用這台裝置上次讀到的結果（`use-feature.ts` 的 `hglobal:learn:features-last`），登入用上次登入的紀錄（`hglobal:learn:last-member`）；問到伺服器後立刻換成最新的。伺服器收回報時仍會再檢查開關與登入。
- **畫面整個出錯（根錯誤畫面）也能回報**：`app/_layout.tsx` 的 `ErrorBoundary` 多一顆「⚠ 回報這個問題」（`features/feedback/feedback-fallback.tsx`，只用最基本元件與固定顏色，因為那時主題與登入狀態都不在了），說明選填，自動附上錯誤訊息與截圖，類型一律「異常回報」。送不出去（沒登入、開關關閉）就提示「錯誤已自動回報」。

- **網頁整個打不開（主程式下載失敗、卡死）也能回報**：伺服器送出每個網頁時插入一小段純網頁程式（`og.ts` 的 `RESCUE_SCRIPT`）；開站 20 秒後 App 還沒畫出來（`window.__hgAppReady` 沒被 `app/_layout.tsx` 設成 true），左下角出現「⚠ 網頁打不開？按這裡回報」，跳出輸入框寫說明後送到 `POST /feedback/stuck`（不用登入；同一來源每小時 3 筆、全站每小時 30 筆；回報人寫「網頁打不開，不知道是誰」）。

## 杜杜龍這邊
- **設定 › 問題回報**（`app/admin/feedback.tsx`，只有超級管理員；設定頁自己一組，不放在別的分組裡——杜杜龍 2026-12-15「找不到」）：依狀態分頁（待處理、處理中、已解決、不處理、全部），每筆可以看截圖、聽錄音、前往該頁、改狀態。
- 有新回報：通知「有登記的人」（超級管理員第一次打開這一頁就自動登記，可在頁面上取消勾選「有新回報時通知我」；`feedback_watchers`）。通知只寫類型與頁面，不寫回報內容。
- 改成「**已解決**」：站內通知＋Email 感謝回報人（文字＝`FEEDBACK_THANKS`，可補一句處理說明），通知連結＝他當時回報的頁面。通知種類 `feedback`（立即寄 Email、推播）。
- 保存：已解決／不處理滿 **90 天**，排程自動清掉截圖與錄音檔（R2 `feedback/…`），文字紀錄保留。

## 正式上線後怎麼拿掉
- 整個功能掛在功能開關 `feedback_report`（設定 › 預覽版與功能開關 ›「問題回報按鈕」）：關閉＝按鈕整站消失、後端也不再收（`POST /feedback` 回 403）。不用改程式、不用部署。
- 要徹底刪除：前端 `features/feedback/`、`app/admin/feedback.tsx`、`_layout.tsx` 的 `<FeedbackButton />`、設定總表與權限總表各一行；後端 `routes/feedback.ts`、`contract/feedback.ts`、排程一行；資料表 `feedback_reports`、`feedback_watchers`。

## 程式
- 後端 `apps/launch/src/routes/feedback.ts`（`POST /feedback`、`PUT /feedback/:id/shot|audio`、`/admin/feedback…`）；資料表 migration 0252；共用格式 `contract/feedback.ts`；測試 `tests/feedback.test.ts`。

- **聊天頁不顯示回報鈕（杜杜龍 2026-12-18）**：底部選單「聊天」（`/notices`）與所有 `/chat/…` 頁面隱藏左下角回報鈕（會蓋住聊天室左下角的「＋」）。判斷在 `feedback-button.tsx` 的 `inChat`。
