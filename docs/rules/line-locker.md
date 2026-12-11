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
- **第二種綁定方式：綁定碼（杜杜龍 2026-12-11）**：會員在「我 › Line儲存櫃」按「產生綁定碼」（`POST /line/pair-code`，6 位數字，資料表 `line_pair_codes`，migration 0220），把數字用 LINE 傳給官方帳號就完成（`line.ts` 收到剛好 6 位數字的文字訊息就比對）。不用在 LINE 裡開網頁、登入，是畫面上主要推薦的做法；綁定連結照樣可用。畫面顯示綁定碼期間每 4 秒看一次綁好了沒。**兩種方式都只用免費的回覆訊息，不扣每月則數。**
- **綁定畫面（杜杜龍 2026-12-11 改版）**：三步驟進度條（①加好友 ②傳綁定碼 ③完成，`BindSteps`）。綁定碼一打開就自動產生（還有 3 分鐘以上效期就沿用同一組，重新整理不會換碼）、9 分鐘自動換新（不再有「重新產生」「重新整理」鈕）；兩顆按鈕＝「複製」與「傳到 LINE」（開 `https://line.me/R/oaMessage/@官方帳號/?綁定碼`，聊天室訊息框已填好，按送出即可，不扣額度）。畫面每 4 秒檢查一次，綁好自動切成已綁定。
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

## 畫面（apps/mobile/src/features/locker/）
- **入口**：主選單「我」宮格最後一格「Line儲存櫃」（`me-page.tsx`，網址 `?tab=locker`；看哪個儲存櫃、哪個資料夾記在 `?lo=`、`?lf=`，瀏覽器上一頁可以退回上一層）。格子名稱比較長，`me-grid.tsx` 對超過 5 個字的名稱自動縮小字級；平板以上所有格子排成一列。
- **`LockerPanel`**（`locker-panel.tsx`，「我」頁的內容）：還沒綁定＝兩步驟說明＋「加官方帳號好友」（電腦、平板另外顯示 QR Code）；已綁定＝LINE 名稱＋解除綁定；自己是別人的共同協作者時，可以切換看哪個儲存櫃、指定 LINE 傳進來放哪個；不符合資格也不是協作者＝說明。
- **`LockerBody`**（`locker-body.tsx`，唯一一份儲存櫃內容畫面，「我」頁、檔案與相簿頁、`/locker/會員編號` 共用）：標題（誰的儲存櫃、誰可以看、主人的設定鈕）→ 目前位置 → 這一層的資料夾（橫向一排）→ 分類 `SegmentTabs`（全部／照片／影片／連結／檔案）→ 內容。照片、影片是縮圖格（手機 3 欄；點了用 `EdmLightbox` 看大圖／`VideoViewer` 播放），連結、檔案是 `CompactRow` 清單列（點了開連結／下載）。
- **每個檔案的分享與加入清單**：清單列右邊固定有「加入清單」「分享」兩顆（`RowAddToList`、`RowShare`）；每個檔案的「⋯」開 `ItemMenuSheet`（開啟、分享連結、加入我的清單、下載；有編輯權另有重新命名、搬到資料夾、壓縮影片、刪除）。分享網址一律 `/f/編號`（`itemHref`）。「我的清單」多一種項目 `locker`（migration 0218；`my-lists.ts` 的 `resolveItems` 顯示「某某的 Line儲存櫃・照片」，檔案刪了顯示已下架；點了開 `/f/編號`）。
- **上傳、新增連結、新增資料夾一律走右下角綠色＋**：`LockerAddFab`（`locker-fab.tsx`）放在頁面最外層（「我」頁、`app/album.tsx`、`app/locker/[owner].tsx`），由 `locker-current.ts` 知道目前開的是誰的儲存櫃、哪個資料夾、能不能編輯；按了選項由 `LockerBody` 開對應的面板。新增會顯示儲存櫃的頁面時，記得在頁面最外層放 `LockerAddFab`。
- **面板**（`locker-sheets.tsx`，全部用共用的 `BottomSheet`／`EditSheet`）：`VisibilitySheet`（誰可以看；不適用的獎銜選單保持顯示、灰色）、`MembersSheet`（共同協作者、分享邀請連結、重設邀請連結要打 ok）、`LockerMenuSheet`、`NameSheet`（新增資料夾／改名／新增連結）、`MoveSheet`。刪除檔案＝`confirmDanger`（打 ok）；刪除資料夾只刪分類、檔案往上搬一層，所以用一般確認（已標 `danger-ok`）。
- **網頁上傳**（`locker-upload.web.ts`）：照片交給伺服器壓；影片原檔上傳並擷取一格預覽圖；一次請求上限 95MB（更大的請用 LINE 傳）。**影片壓縮**：`compressLockerVideo` 把影片抓回瀏覽器、依專屬設定用共用的 `compressVideo` 重新錄製（時間約等於影片長度），壓完比原檔小才換掉，否則只把「待壓縮」標記拿掉。App 版（`locker-upload.ts`）還沒有上傳與壓縮。
- **頁面**：`/line-bind`（綁定，登入後自動完成）、`/locker-join`（共同協作者邀請）、`/f/[id]`（單一檔案頁 `LockerItemScreen`）、`/locker/[owner]`（某位會員的儲存櫃）。`line-bind`、`locker-join`、`locker`、`f`、`album`、`line` 已加進短網址保留字（`RESERVED_SLUGS`）與底部選單的固定頁面（`nav-tabs.tsx`）。
- **檔案與相簿頁**（`lightbox-library.tsx`）：`kind === "locker"` 的資料夾不讀相簿照片，直接顯示 `LockerBody`；上方搜尋框「此頁」會過濾儲存櫃的資料夾與檔案名稱。相簿自己沒有照片、只有下一層時（Line儲存櫃這一層），下一層資料夾用整頁格子排，搜尋「此頁」可以用名字找會員的資料夾。

## 後台（設定 › Line儲存櫃，超級管理員；功能總表 `menu.ts` 的 `locker` 組，已登記 `PERM_PAGES`）
- **會員空間統計**（`app/admin/locker-stats.tsx`，`GET /admin/locker/stats`）：整體狀態（總用量、儲存櫃數、還沒存好的 LINE 訊息、LINE 金鑰有沒有設定、收訊網址可複製）＋每位會員一列（已用空間、照片／影片／連結／檔案各幾個、壓縮省了多少、還沒壓縮的影片數、協作者數、有沒有綁定 LINE），**點一列跳到那位會員的儲存櫃**（`/locker/會員編號`）。可依空間、最近上傳、姓名排序。
- **Line儲存櫃設定**（`app/admin/locker-settings.tsx`，存進畫面設定 `app.locker*`，`PUT /admin/ui-config`）：**只對 Line儲存櫃生效**，和「儲存空間管理」的全站圖片／短片設定互不影響。欄位：最低獎銜 `lockerMinRank`（預設白金）、照片 `lockerImgFormat`／`lockerImgQuality`／`lockerImgMaxSide`（預設照杜杜龍目前相簿的設定：AVIF、60%、4096）、影片 `lockerVideoMaxHeight`／`lockerVideoKbps`／`lockerVideoFps`（720p、2500、30）、單檔上限 `lockerFileMaxMb`（200）、每人空間上限 `lockerQuotaGb`（20，0＝不限）。整頁一個儲存鈕（`SettingsFooter`＋`useUnsavedPrompt`）。改設定只影響之後存進來的檔案，已存的不重壓。
- 每個檔案的大小顯示照全站規則用 `sizeText`（MB、小數一位）；儲存櫃的總用量用 `bytesText`（自動換 GB／MB）。

## 網址
- 每位會員的儲存櫃與裡面每個資料夾都有自己的網址：`/album/Line儲存櫃/姓名/資料夾/…`（繼承上一層；規則見 `docs/rules/cards-zones.md`「檔案與相簿每一層都有自己的網址」）。`GET /locker/view` 會帶 `rootPath`、`lockerPath`、`lockerSlug`，每個資料夾與目前位置的每一段都帶 `path`。
- `LockerBody alias`（檔案與相簿頁、`/locker/會員編號`、`/album/…` 直接開）會把網址列換成目前這一層的網址；「我」頁不換（位置記在 `?lo=`、`?lf=`）。
- 網址名稱：儲存櫃設定 ›「網址名稱」（主人或超級管理員；預設＝姓名，同名的第二位自動加 -2）、資料夾「⋯」›「網址名稱」（有編輯權的人；預設＝資料夾名稱）。「分享我的儲存櫃」分享的就是這個網址（「不公開、有連結可看」時後面帶 `?k=鑰匙`）。
- 單一檔案仍用 `/f/編號`（永久不變，不受資料夾網址影響）。
- **綁定碼永久固定、綁好就隱藏（杜杜龍 2026-12-11 第三版，取代前面「10 分鐘有效、用過就刪、9 分鐘換新、3 分鐘內沿用」）**：每位會員固定一組 6 位數綁定碼（`line_pair_codes`，`expires_at` 固定 9999 年），永久有效、不會換、不會給別人用（代碼是主鍵）；重新綁定或綁第二個 LINE 帳號都用同一組。綁定成功後「我 › Line儲存櫃」整個綁定區塊隱藏；「解除 LINE 綁定」移到儲存櫃設定（⚙）選單；有兩個以上儲存櫃可放時，只留「LINE 傳進來放進：」切換。
- **每一則都回覆（杜杜龍 2026-12-11，取代「同一個人 60 秒內只回一則」）**：已綁定的會員傳的每一則（照片、影片、檔案、網址、一般文字）都個別回覆，內容寫明收到什麼（「✅ 已收到照片／影片／檔案「檔名」／N 個連結，正在存進你的 Line儲存櫃」＋儲存櫃連結）。回覆訊息每則都有自己的回覆權、不扣額度。還沒綁定的人仍是 60 秒內只回一次綁定說明。
- **先處理再回覆結果、重複不存、錯誤也告知（杜杜龍 2026-12-11，取代上一條「收到就回已收到」）**：已綁定會員傳的每一則，先在背景處理那一則（`processLineInbox` 的 `messageId`），處理完才用那一則的回覆權回覆結果：
  - ✅ 已存好：「照片已存進你的Line儲存櫃」＋連結；
  - ℹ️ 重複：「這個照片／影片／檔案／連結已經存過了（「原檔名」），這次不重複存」；
  - ⚠️ 失敗：寫出原因（檔案太大、空間滿了、LINE 已不保留、沒有使用資格…）；程式出錯也回「處理時發生錯誤，請稍後再傳一次」；
  - ⏳ 40 秒內處理不完（大影片）：先回「檔案比較大，正在存進…請稍後到儲存櫃查看」，背景照樣存完。
- **重複怎麼判斷**（`addLockerFile`／`addLockerLink`，同一個儲存櫃內）：照片＝原檔內容指紋 SHA-256 一樣（`locker_items.content_hash`，migration 0222）；影片＝同大小（LINE 的影片檔名每次不同）；其他檔案＝同檔名＋同大小；連結＝同網址。網頁上傳重複的也一樣擋下（回 409「已經存過了」）。只比對這次之後存進來的照片指紋，舊照片沒有指紋、不會被當成重複。
- **同一批傳送的只回一次（杜杜龍 2026-12-12，取代「每一則都個別回覆」）**：一次選很多張照片／檔案一起傳，只回一則，內容依結果分行統計（✅ 幾張照片、幾支影片已存進／ℹ️ 幾個已經存過／⚠️ 幾個沒存成功與原因／⏳ 幾個還在處理）；只有一則時照舊寫具體結果。做法（`line.ts`）：每則處理完先等 `batchQuietMs`（2.5 秒），收件匣裡有比自己更新、還沒回報的訊息就不回，交給最後那一則；最後那一則等整批處理完（最多到收到後 45 秒）再回報所有 `line_inbox.replied = 0` 的訊息並標成已回報（migration 0223；超過 10 分鐘的舊訊息不算同一批）。回覆文字唯一一份在 `batchReplyText`。分開傳（間隔超過約 3 秒）仍各回一則。

## 儲存櫃網址統一用會員編號（杜杜龍 2026-12-12，取代「預設網址＝/finder/Line儲存櫃/姓名」）
- **網址＝`/<國碼二碼><會員編號>/LINE`**（例 `learn.hglobal1985.com/TW9475831/LINE`，`LINE` 大小寫都認）；裡面的資料夾接在後面（`/TW9475831/LINE/資料夾`）。**夫妻共用同一個編號：加 `-1`、`-2`**（`/TW9475831-1/LINE`；不能用 `#`，瀏覽器不會把 # 後面送到伺服器、LINE 裡的連結也會斷）；沒寫 -1／-2 時畫面列出兩位讓人選。先後順序用會員代號排序、固定不變。
- 程式：`core/locker-code.ts`（`lockerCodeOf`、`lockerCodePath`、`ownersByCode`；代碼一律即時問會員中心 `lookupPublicCodes`／`resolvePublicCode`，**不寫進資料庫**）；`GET /locker/by-code?code=&path=`；`/locker/view` 的 `lockerPath` 與各資料夾 `path` 改用會員編號網址並回 `byCode: true`（會員中心查不到編號才退回舊的 `/finder/…/姓名`）。畫面組網址一律用 `lockerPathUrl(path, byCode)`（`locker-util.ts`）。路由 `app/[slug]/[name].tsx`（認 `LINE`）與 `app/[slug]/[name]/[...rest].tsx`，頁面 `locker-code-page.tsx`。
- 舊網址（`/finder/Line儲存櫃/姓名`、`/locker/會員代號`）照樣打得開，開了之後網址列自動換成會員編號網址。會員改過編號：舊的 `/舊代碼/LINE…` 由 `worker.ts` 永久轉到新代碼。`byCode` 時儲存櫃設定的「網址名稱」改成灰色只能看（固定用會員編號）；資料夾仍可自訂網址名稱。我的清單網址名稱不可取 `line`。
- LINE 官方帳號回覆裡的連結也改成這個網址（查不到編號才用 `/learning?tab=locker`）。
- **第一次使用要先確認會員編號**（`locker-number-gate.tsx`，「我 › Line儲存櫃」有自己的儲存櫃而且還沒確認時，整格只顯示這張卡）：先查會員中心（`GET /me/central-profile` 的 `memberNumber`＋`memberCountry`）——已填過就顯示「TW9475831」請會員按「正確」或「修改」；沒填過（仍是系統隨機編號）就要填寫，必填、只填數字，**國碼（ISO 二碼）由會員中心依會員國家自動帶入**（中央規定畫面不讓會員選國家）。儲存＝`PUT /me/central-profile` 的 `member_number`（和基本資料、清單分享同一條路）。確認後 `POST /locker/code-ok` 記在 `lockers.code_ok`（migration 0224，只記是否確認、不存編號），之後不再問。只是別人協作者、沒有自己儲存櫃的人不用確認。
- **LINE 回覆裡的會員編號網址不加任何參數**（杜杜龍 2026-12-12：要乾淨，就是 `https://learn.hglobal1985.com/TW9475831/LINE`，不可加 `?openExternalBrowser=1`）。綁定連結（要登入）仍保留那個參數。
- **純文字也存（杜杜龍 2026-12-12）**：LINE 傳來沒有網址的文字，存成一個文字檔（分類「檔案」，檔名＝文字第一行最多 30 個字＋`.txt`，內容＝全文），回覆「✅ 文字已存進…」；一模一樣的文字再傳算重複。有網址的文字照舊只存網址。6 位數綁定碼不存。
- **分類標籤不顯示數量**（杜杜龍 2026-12-12）：全部／照片／影片／連結／檔案，只有名稱。
- **儲存櫃網址的分享預覽卡（杜杜龍 2026-12-12）**：`/TW9475831/LINE`（含資料夾網址）貼到 LINE 等地方時，標題＝「會員暱稱 | 寰宇行動大學🎓」、縮圖＝該會員的大頭照（`core/locker-code.ts` 的 `lockerShareCard`，`worker.ts` 套用；說明文字沿用全站預設）。儲存櫃設成「只有自己看」、找不到會員時用全站預設卡；沒有大頭照只換標題。
- **別的會員也存過一樣的：提醒但照樣存（杜杜龍 2026-12-12）**：LINE 傳來的東西存好後，比對其他會員的儲存櫃（`core/locker.ts` 的 `sameElsewhere`，判斷方式同「重複檔案」：照片與文字比內容、影片比大小、檔案比檔名＋大小、連結比網址），有的話在 LINE 回覆加一行「提醒：某某、某某也存過一樣的照片。」（本名，最多 5 位）。**儲存櫃設成「只有自己看」或「有連結才能看」的會員不列出。**索引 migration 0226。
- **多人同時大量上傳的容量評估（2026-12-12）**：每個檔案的雲端檔名都是唯一的隨機編號，不會撞到「同一檔名每秒只能寫一次」的限制；影片與檔案邊讀邊存、不佔記憶體；單檔上限由設定 `lockerFileMaxMb` 控制。LINE 來的檔案是伺服器向 LINE 下載再存（不經過會員的瀏覽器）；沒存完的由每 10 分鐘的排程接手重試。
- **預覽卡再調整（杜杜龍 2026-12-12，取代上面「縮圖＝大頭照」的寫法）**：標題改「會員暱稱 | 寰宇大學🎓」（短一點才不會被截斷）；縮圖**不用 Google 帳號預設的大頭照**，改用會員自己上傳到行動大學的照片（設定頁的人物照 `sharerPhotos`＋在行動大學換過的大頭照 `avatar_set_at`），每次開網址隨機一張；沒有上傳過就用全站預設圖。
- **LINE 回覆前面加本名稱呼（杜杜龍 2026-12-12）**：已綁定會員的每一則回覆第一行是「本名，」（`realNameOf`：會員中心的真實姓名，讀不到用他儲存櫃的名稱；都沒有就不加）。
- **會員編號網址的儲存櫃頁，上一頁＝這位會員的個人頁**（`/TW9475831/LINE` 按返回 → `/TW9475831`；杜杜龍 2026-12-12，`locker-code-page.tsx` 的 `backTo`）。
