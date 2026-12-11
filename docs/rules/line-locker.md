# Line儲存櫃（杜杜龍 2026-12-11）

會員把**照片、影片、網址連結、其他檔案**傳給官方 LINE 帳號（寰宇行動大學，@113kwmli），自動存進自己的「Line儲存櫃」。
從主選單「我」的「Line儲存櫃」格子進入；同一份內容也掛在「檔案與相簿 › Line儲存櫃 › 會員真實姓名」底下。

## 程式位置
- 資料表：migration `0217_line_locker.sql`（`line_binds` 綁定、`line_bind_codes` 綁定代碼、`line_inbox` 收件匣、`lockers` 儲存櫃、`locker_members` 共同協作者、`locker_folders` 資料夾、`locker_items` 檔案）。
- 共用格式與常數：`apps/launch/src/contract/locker.ts`（`LOCKER_NAME`、四種內容 `LOCKER_KINDS`、瀏覽權限 `LOCKER_VIS`、`lockerKindOf`、`extractUrls`）。
- 核心：`apps/launch/src/core/locker.ts`（權限 `accessMany`／`lockerAccess`、存檔 `addLockerFile`／`addLockerLink`、讀取網址 `rawUrl`、掛進相簿 `lockerAlbumFolders`）。
- LINE 收訊與綁定：`apps/launch/src/line.ts`。網址：`apps/launch/src/routes/locker.ts`。測試：`tests/line-locker.test.ts`。

## LINE 串接
- 收訊網址（填在 LINE Official Account Manager › Messaging API › Webhook 網址）：`https://learn.hglobal1985.com/api/v2/line/webhook`。
- 金鑰由杜杜龍放在 Cloudflare 後台（Worker `learn` 的變數與機密），**程式庫、資料庫、對話都不放**：`LINE_CHANNEL_SECRET`（驗證 LINE 傳來的訊息）、`LINE_CHANNEL_ACCESS_TOKEN`（下載檔案與回覆）。官方帳號 ID `LINE_BOT_ID` 不是機密，寫在 `wrangler.jsonc`。沒設定金鑰時收訊網址回 503、「我」頁顯示「尚未開通」。
- **絕不使用會扣每月訊息則數的做法（杜杜龍永久指定）**：只用「回覆訊息」（reply，免費、不算則數）。不可使用 push、multicast、broadcast、narrowcast；測試會檢查沒有呼叫這些網址。同一個人 60 秒內只回一則（一次傳很多張不洗版）。
- 流程：驗證簽章（`x-line-signature`）→ 訊息記進 `line_inbox`（同一則重送不會記兩次）→ 回覆 → 立刻回 200；下載與存檔在背景做（25 秒內），沒做完或失敗由每 10 分鐘的排程 `processLineInbox` 重試（最多 6 次）。收件匣保留 30 天。
- 只收一對一聊天；群組裡的訊息、貼圖、位置不收。文字訊息只存裡面的網址（最多 10 個），沒有網址就回覆使用說明。
- 分類：`image`→照片；`video`→影片；`text` 裡的網址→連結；`audio`、`file`→檔案（檔名是照片／影片副檔名的 `file` 也歸到照片／影片）。**不是照片也不是影片的全部算檔案。**

## 綁定（簡單、不要求安全性）
- 還沒綁定的 LINE 帳號加好友或傳訊息時，回覆一個綁定連結 `/line-bind?c=代碼&openExternalBrowser=1`（一個 LINE 帳號固定一個代碼；`openExternalBrowser=1` 讓 LINE 用手機預設瀏覽器開，LINE 內建瀏覽器不能用 Google 登入）。
- 會員點連結、登入行動大學就完成綁定（`POST /line/bind`）。綁定前傳的內容先保留在收件匣，綁定完成馬上存入。
- 一個 LINE 帳號只綁一位會員（重新綁定＝換人）；一位會員可以綁好幾個 LINE 帳號。「我」頁可以解除綁定（已存的檔案不受影響）。

## 誰可以用
- **擁有儲存櫃**：預設白金以上（`app.lockerMinRank`，後台「設定 › Line儲存櫃」可調）；超級管理員一律可以。符合資格的人第一次打開「我 › Line儲存櫃」或用 LINE 傳東西時自動建立。
- **資料夾名稱＝會員真實姓名**（中央 `legal_name`，沒填用暱稱）；姓名或中心在會員中心改了，下次打開會跟著更新。這是杜杜龍明確指定要存的（其他地方的本名仍然不存資料庫）。
- **共同協作者**：任何獎銜都可以；由擁有者產生邀請連結（`/locker-join?t=鑰匙`），對方登入後按加入。協作者可以上傳、新增資料夾、整理、刪除；不能改瀏覽權限與協作者名單。最多 50 位。擁有者可以重設邀請連結（舊連結失效）、移除協作者；協作者可以自己退出。
- **LINE 傳進來放哪**（`destinationOf`）：在「我」頁指定的儲存櫃（仍有權限時）→ 自己的（符合資格）→ 自己是協作者的第一個 → 都沒有就不收並回覆原因。

## 瀏覽權限（擁有者本人設定，預設完全公開）
- `public` 完全公開（訪客也能看）／`center` 和擁有者同中心的會員／`rank` 指定獎銜以上的會員／`link` 不公開、但拿到連結的人都能看／`private` 只有自己與協作者（主動補上的第五種）。
- **不論哪一種：擁有者、共同協作者、超級管理員、白金以上會員（`LOCKER_VIEW_ALL_RANK`）一律看得到。**
- `link`：儲存櫃網址要帶鑰匙 `?k=`；單一檔案的分享網址（`/f/編號`，編號是亂數）本身就算連結，打開看得到那個檔案但不能逛整個儲存櫃。`link`、`private` 的儲存櫃不會列在「檔案與相簿」給沒權限的人看；`center`、`rank` 進不去的人看得到資料夾但有鎖頭與原因。
- 權限一律由伺服器判斷（`lockerAccess`）；新增任何會回傳儲存櫃內容的網址都要先過它。

## 檔案怎麼存、怎麼讀
- 雲端儲存路徑 `locker/會員編號/檔案編號.副檔名`（縮圖 `.t.jpg`）。**檔案編號就是分享網址 `/f/編號`，搬資料夾、改名都不會變。**
- 照片：伺服器收到就依「Line儲存櫃專屬設定」壓縮（格式、畫質、長邊上限）並產生 480 像素縮圖；壓完沒有比較小就留原檔。超過 40MB 的照片當一般檔案原樣存。
- 影片：伺服器沒有影片轉檔能力，**LINE 傳來的先原檔存**（LINE 自己已經壓過一次），標記「待壓縮」；有編輯權的人用瀏覽器打開儲存櫃時，可依專屬設定的影片規格在瀏覽器內壓縮後換掉原檔（`PUT /locker/items/:id/replace`）。縮圖用 LINE 提供的預覽圖。
- 其他檔案：原樣存。
- 讀取：`<img>`、`<video>` 不能帶登入憑證，所以伺服器確認權限後發簽名網址 `/api/v2/locker/raw?k=…&e=…&s=…`（用既有的 `MEDIA_URL_SECRET` 簽，有效 1～2 天，同一天內網址不變）。**只有照片、影片、聲音可以直接顯示；其他類型（含 HTML、SVG）一律強制下載**，避免有人上傳帶程式碼的檔案在本站執行。
- 上限：單一檔案 `app.lockerFileMaxMb`（預設 200MB）、每位會員 `app.lockerQuotaGb`（預設 20GB，0＝不限）。超過就不存，LINE 傳來的會在收件匣標成失敗。
- 每週備份包含儲存櫃的資料表（不含連結鑰匙與邀請鑰匙；檔案本體不在備份裡）。

## 掛進「檔案與相簿」
- 每位會員的儲存櫃是自建相簿「Line儲存櫃」（杜杜龍自己建的那一個；找不到會自動建）底下的資料夾：`AlbumFolder.kind = "locker"`、`id = locker:會員編號`、`parent = album:相簿編號`（`lockerAlbumFolders`，由 `albumsIndex` 併進 `customs`）。內容不走 `/albums/folder`，由 `/locker/view` 讀。
