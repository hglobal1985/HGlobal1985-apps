# 教材逐字稿批次（杜杜龍 2026-12-17）

杜杜龍要求：全站所有影片不論多長都要有逐字稿；後台要能手動選「課程／系列／中心」開始做、看得出哪些做完哪些還沒、能即時看進度。

## 在哪裡
- 後台頁：設定 › 逐字稿批次（`apps/mobile/app/admin/media-tr.tsx`，只有超級管理員；已登記功能總表 `menu.ts` 與權限總表 `PERM_PAGES`）。
- 後端：`apps/launch/src/core/media-tr.ts`（全部邏輯）、`routes/media-tr.ts`（網址 `/admin/media-tr*`）、資料格式 `contract/transcribe.ts` 的 `MediaTr*`、資料表 `media_tr`／`media_tr_parts`／`media_tr_usage`（migration 0275）。

## 做法（不要另寫一套）
- **工作單位是「聲音來源」不是章節**：`src = 種類:編號`（`audio:R2 鍵`、`mux:播放編號`、`youtube:影片編號`）。好幾個章節共用同一個檔案／同一支影片時只轉一次；章節自己的那一段用開始／結束秒數從分鐘段裡取（`lessonTranscript`）。
- 聲音切成一分鐘一段（`openAudio`），每段交給 Cloudflare Whisper（`@cf/openai/whisper-large-v3-turbo`），文字一段一列存進 `media_tr_parts`；中斷後從沒做的段接著做，不重頭來。
- **全部在背景佇列跑**（`learn-jobs`，訊息 `type: "media-tr"`；`runMediaTr` 一次最多約 11 分鐘，做不完自己再排一則），每 10 分鐘的排程 `tickMediaTr` 當保險。頁面只是讀進度，離開不影響。
- 聲音怎麼來：聲音檔直接讀課程原本的 R2 檔（**絕不刪**）；Mux 影片請 Mux 產生純聲音檔（static rendition `audio.m4a`），下載到 R2 `tr-media/` 暫存，轉完刪掉暫存並把 Mux 上那份也刪掉；YouTube 走儲存櫃同一個外部服務（`downloadYoutubeAudio`），受「YouTube 每天最多幾支」限制。**YouTube 的聲音檔永遠不刪、與影片編號綁定（杜杜龍 2026-12-17 永久規定，見 docs/rules/line-locker.md「YouTube 聲音檔永遠不刪」）**；已經保存過的影片直接用，不再扣點數。
- **不做 Claude 潤稿與摘要**（全站量太大、費用高）；只有 Whisper 原文加專有名詞提示。

## 花費（預設完全不花錢）
- 設定存 `ui_settings` 鍵 `media_tr`（`MediaTrSettings`）：總開關、允許付費（預設關）、每月上限美元、免費額度最多用幾成（預設 70%）、YouTube 每天幾支、同時幾段、專有名詞。
- 免費額度與全站 AI 共用（`reserveAi`）；用到上限就把該來源標成 `paused`（等明天），隔天（UTC 換日＝台灣早上 8 點）自動接著做。開了付費才會超過，付費的用量記在 `media_tr_usage`，到每月上限就停。
- 改這些數字或加新的收費行為前先問杜杜龍。

## 頁面規則
- 進度每 3 秒自動更新（沒東西在做時 15 秒）。**設定獨立成自己的分類頁「逐字稿批次設定」（杜杜龍 2026-12-16 指定：先從逐字稿批次頁搬到 YouTube 取得聲音頁，再獨立出來；`app/admin/media-tr-settings.tsx`，排在「逐字稿批次」與「YouTube 取得聲音」之間，自己一個儲存鈕；不要再併回其他頁）**；逐字稿批次頁本身沒有儲存鈕；「開始／停止／優先做／重做」按了就生效不再確認；只有「刪除逐字稿」用 `confirmDanger()`。
- 不能按的鈕保持顯示、灰色，下面小字寫原因。圖示一律線條圖示，不用 emoji。
- 目前逐字稿只有後台看得到；要顯示給學員（課程頁）或拿來搜尋，是下一步，做之前先問杜杜龍。

## 逐字稿時間軸與 CC 字幕（杜杜龍 2026-12-16）
- **Whisper Large v3 Turbo 有時間軸**（實測：回傳 `segments`＝每一句的起訖秒數、`words`＝每個字的起訖秒數、`vtt`）。批次轉文字時用 `whisperCues()`（`contract/transcribe.ts`）整理成短句存進 `media_tr_parts.segs`（migration 0277；JSON `[[開始秒, 結束秒, 文字]]`，秒數從那一分鐘段的開頭算起）。**2026-12-16 以前轉好的沒有時間軸，要「重做」才有。**
- 字幕網址：`GET /courses/:課程/lessons/:教材/captions`（看得到這一堂的人才拿得到；`lessonCaptions()` 換算成影片本身的秒數，只取章節自己的那一段），回 `{ enabled, defaultOn, size, cues }`。
- 播放器：`features/player/captions.ts`（讀字幕、開關記在瀏覽器 `hglobal:learn:cc`、`cueAt` 找當下那一句）；共用控制列 `ControlsBar` 的 `cc` 鈕（沒有字幕＝灰色、按了說明）；字幕疊在影片下緣、控制列上方（`player-layer.web.tsx`）。純音檔不顯示字幕。
- 設定都在「逐字稿批次設定」頁（`MediaTrSettings`）：`cc` 顯示 CC 鈕、`ccDefaultOn` 預設開、`ccSize` 字體大小、`ccChars` 一句最多幾個字、`bgAudio` YouTube 縮小畫面改播聲音檔（關掉＝播放資料不再附 `bgAudio`）。新增播放／逐字稿相關的開關一律加進這一頁。
- 還沒做：儲存櫃檔案的逐字稿（`locker_transcript_parts`）沒有時間軸與字幕；App（非網頁版）沒有字幕。

## 設定頁分類（杜杜龍 2026-12-16「逐字稿批次不應該放在 Line儲存櫃」全盤重新分類）
- 設定的功能總表（`features/settings/menu.ts`）新增兩組：**「逐字稿與字幕」**（逐字稿批次、逐字稿批次設定、YouTube 取得聲音、AI 逐字稿額度）與 **「LINE 官方帳號」**（自動回覆、收回設定、LINE 選單）。
- **「Line儲存櫃」只放儲存櫃本身的設定**：儲存櫃會員（空間統計＋LINE 綁定）、儲存櫃資格與容量（家族 `lockerQuota`：資格與容量＋年資容量獎勵＋權限例外，同一格、進去後上方分頁切換）、壓縮設定。
- 「預覽版與功能開關」從「人員與權限」搬到「全站設定」。
- 以後新增逐字稿、字幕、聲音相關的後台頁放「逐字稿與字幕」；LINE 聊天室相關放「LINE 官方帳號」；不要再塞進「Line儲存櫃」。

## 儲存櫃影音的 CC 字幕（杜杜龍 2026-12-17）
- 儲存櫃的影片、聲音檔、YouTube 連結，逐字稿轉文字時一樣存下每一句的起訖時間（`locker_transcript_parts.segs`，migration 0278）；每段起點＝前面各段分鐘數加總。
- 字幕網址 `GET /locker/item/:id/captions`（帶 `k`／`t` 鑰匙，權限同檔案頁；逐字稿沒開放給別人時只有上傳者拿得到）。
- 畫面：`VideoViewer` 與儲存櫃的 `YouTubeViewer` 給 `captions` 就會在控制列出現 CC 鈕、字幕疊在影片下緣；共用模組 `packages/ui/src/features/player/viewer-captions.tsx`（`useViewerCaptions`、`cueAt`，課程播放器也用同一份 `cueAt`）。開關記在瀏覽器同一個鍵，課程與儲存櫃共用。
- 設定沿用「逐字稿批次設定」頁的 CC 字幕區塊（開放、預設開、字體大小、每句字數），不另做一份。
- 舊的儲存櫃逐字稿沒有時間軸，要上傳者按「重新辨識」重做才有字幕（見下面「儲存櫃逐字稿重新辨識」；關掉再打開不會重做）。iOS／Android App 版的檢視視窗還沒有字幕（只有網頁版）。
- 背景轉文字跑的是正式站程式：存時間軸的後端一定要先上正式站，只放預覽版存不到。

## 查詢每個教材的進度（杜杜龍 2026-12-17「分類查詢：已完成、未完成、異常」）
- 在「逐字稿批次」頁的「查詢每個教材的進度」區塊（不另開一頁）：分類 全部／已完成／進行中／還沒做／異常（失敗、已停止）／沒有字幕（已完成但沒有時間軸，CC 開不了），可搜尋課程或章節名稱，一次 50 筆、上一頁／下一頁。
- 後端 `GET /admin/media-tr/list?group=&q=&offset=`（`mediaTrList`，`core/media-tr.ts`）；每一列沿用 `SourceRow`（開始／優先做／停止／看逐字稿／重做／刪除），不另做一套列。新增狀態時要同時歸進 `listGroupOf` 的分類。

## CC 字幕斷句照語意切（杜杜龍 2026-12-17 回報「…健康需｜求之後」切在句子中間）
- 斷句只在 `whisperCues()`（`apps/launch/src/contract/transcribe.ts`，課程教材與儲存櫃共用）：句號問號一定切；逗號、頓號夠長（5 字以上）就切；講話停頓 0.45 秒以上就切；快超過字數上限（後台「每句最多幾個字」）時可以多超出 `CC_OVER`（5）個字去找標點或停頓，還是沒有才退回「停頓最長」的地方或上限硬切。跨 Whisper 段落會接起來一起切。
- 斷句是在「辨識當下」決定並存進資料庫的：**改了斷句規則或每句字數，舊的逐字稿不會變，要按「重做」重新辨識才會套用**。

## 字幕設定（每個人自己調 CC 字幕的樣子，杜杜龍 2026-12-17）
- 入口：底部選單「設定」頁 ›「顯示」›「字幕設定」（`app/settings/captions.tsx`）。**會員與訪客都看得到、都可以用**，設定記在這台裝置的瀏覽器（鍵 `hglobal:learn:cc-style`），不存伺服器。
- 可以調：字體大小（照網站預設＋6 級）、字的顏色（6 色）、字體（黑體／圓體／細明體；裝置沒有內建圓體或細明體時，**自動下載免費開源字型並顯示下載進度**：圓體＝jf open 粉圓 Huninn、細明體＝思源宋體 Noto Serif TC，都是 SIL OFL 授權，檔案在 `apps/mobile/public/fonts/`（各約 1.3MB、常用字，授權文字放在旁邊），下載一次存在裝置的 Cache Storage；做法在 `caption-fonts.web.ts`，`CaptionText` 會自動觸發，所以播放時也會自己載入）、粗體、字距、底色深淺（5 級；黑字自動配白底）、框線（無／細／粗）、陰影、位置（影片下方／上方）。三種範本（經典黑底、電影黃字、大字清晰）一按套用；頁面最上方固定一張即時預覽圖。
- **按了就生效，沒有儲存鈕**（App 最高原則：減少打擾），所以不需要未儲存提醒。
- 樣式的定義、存放、範本只有一份：`packages/ui/src/features/player/caption-style.ts`；畫字幕一律用 `CaptionText`（`caption-text.web.tsx`／`caption-text.tsx`）。課程與儲存櫃播放器（`player-layer.web.tsx`）、全螢幕檢視視窗（`viewer-captions.tsx`）、設定頁預覽都用它，**不可在別處另寫字幕樣式**。新增樣式選項＝改 `CaptionStyle`、`clean()`、`CaptionText` 與設定頁四處。
- 沒調過大小的人，大小照後台「逐字稿批次設定」的字幕大小（1～3 對應 15／18／22px）。

## 儲存櫃逐字稿「重新辨識」（杜杜龍 2026-12-17）
- 有時間軸功能之前轉好的逐字稿沒有字幕時間（`locker_transcript_parts.segs` 是空的），所以 CC 鈕是灰色。**關掉再打開逐字稿不會重做**（只是開關顯示）。
- 上傳者在檔案分享頁按「編輯」› AI 逐字稿卡的「重新辨識（更新 CC 字幕）」才會整份重做（`POST /locker/items/:id/transcript` 帶 `redo: true`，會用到當天分鐘數）；YouTube 連結用原本的「自動取得聲音，再轉一次」（用保存的聲音檔，不重新下載）。
- AI 不可以自己主動幫任何人重做逐字稿，一律由杜杜龍或上傳者自己按。

## 檔案分享頁預覽區跟著捲動縮小（杜杜龍 2026-12-17）
- `/f/編號` 上半部預覽區一開始佔螢幕一半；頁面往上捲時跟著縮小，縮到**和課程教材封面一樣高**（`useStageHeight()`，`apps/mobile/src/ui/stage-frame.tsx`，手機＝`STAGE_PHONE_H`）就停住固定。兩邊高度永遠讀同一個來源，改課程封面高度時這裡自動跟著變，不可另寫數字。
- 做法：`Screen` 的 `stageCollapse={{ full, min }}`（共用，其他頁要同樣效果直接用）。預覽區的綠色按鈕靠下對齊。

## 後台「逐字稿音檔容量」（杜杜龍 2026-12-17）
- 設定 ›（逐字稿分組）›「逐字稿音檔容量」（`app/admin/tr-audio.tsx`，`GET /admin/tr-audio`，`core/tr-audio-stats.ts`；只有超級管理員、只能看不能改）。
- 顯示：合計佔用與佔全站免費額度的比例、分類（永久保存的 YouTube 聲音檔 `yt_audio_files`／轉文字暫存檔 `locker_transcript_audio`＋雲端 `tr-media/`）、每小時約佔多少的推估、每月新增、最大的 30 個檔案、和雲端實際檔案（`yt-audio/`）對帳。
- 不算在這裡：直接上傳的音檔教材、儲存櫃檔案本身（在「儲存空間管理」）、Mux 的純聲音檔（存在 Mux）。之後新增任何「為了逐字稿而存的聲音檔」要加進這個統計。
- 這一頁**不提供刪除**（YouTube 聲音檔永遠不刪）。

## 字幕字體六款（杜杜龍 2026-12-17）
- 字幕設定的字體共六款、風格要差很多：黑體（裝置內建）、圓體（jf open 粉圓）、細明體（思源宋體）、楷體（霞鶩文楷）、像素體（俐方體11號；原本的手寫體和楷體看不出差別，杜杜龍 2026-12-17 要求換掉）、海報體（WDXL 潤飾字體）。後五款都是 SIL OFL 開源字，檔案與授權文字放 `apps/launch/big-static/fonts/`，裝置沒有就自動下載並顯示進度。
- 新增字體只改兩處：`caption-style.ts` 的 `CAPTION_FONTS`、`caption-fonts.web.ts` 的 `WEB`；設定頁用一列三個的格子，不要改回一列切換鈕（六個放不下）。

## 分享頁標籤列固定、預覽區可滑動（杜杜龍 2026-12-17）
- 檔案分享頁往上滑：預覽區縮到和教材封面同高後固定，「縮小版名片卡＋留言｜摘要｜逐字稿｜資訊標籤列」一起緊貼在它下面固定不消失（2026-12-17 再改：名片卡也一起固定，檔名捲走）（`Screen` 的 `stageCollapse`＋CSS sticky）。
- 手指按在預覽區上也能上下滑動頁面：預覽區放在捲動內容裡面，不可改回蓋在上面的絕對定位。

## 全螢幕「縮小」鈕（杜杜龍 2026-12-17）
- 放右上角、X 圖案＋「縮小」、高 56；鋪滿視窗與真正全螢幕都顯示。按鈕帶 `data-fs-exit`，`rotate-fullscreen.web.ts` 的 `upgrade` 看到它就不升級全螢幕；全螢幕要求成功時若已按縮小（`landed()`）就立刻退出。以前按縮小會「沒縮小、畫面卡住剩一半」就是少了這兩道。

## 大型靜態檔放雲端儲存空間（2026-12-17）
- 字幕字體與 PDF 閱讀元件很大，包進伺服器程式會超過 Cloudflare 的大小上限（預覽版上傳失敗過）。所以放在 `apps/launch/big-static/`（`fonts/`、`pdfjs/`），**不要放回 `apps/mobile/public/`**。
- 新增或更新檔案後跑 `node apps/launch/scripts/upload-big-static.mjs`，會傳到儲存空間的 `static-web/`；網址 `/fonts/…`、`/pdfjs/…` 由 `src/big-static.ts` 從儲存空間送出。
- `static-web/` 是網站自己的檔案，清理舊檔時不可刪。

## App 內看 PDF（杜杜龍 2026-12-17）
- 檔案分享頁：PDF 的預覽區直接顯示第一頁；按「打開文件」在 App 內全螢幕閱讀，下方「上一頁／下一頁」與「大小」橫向拉桿（100%～400%，電腦用）、手機可兩指開合放大縮小、放大後可左右上下拖曳，手機返回鍵＝關閉（`features/locker/pdf-view.web.tsx`，用開源 pdf.js，不經過第三方網站）。
- Word、PPT、Excel 用微軟線上檢視器在 App 內看（杜杜龍 2026-12-17 決定；`OfficePreview`／`OfficeViewer`）：把檔案的限時簽章網址交給微軟，檔案內容會經過微軟伺服器。其他文件類型仍開外部 App。
- 預覽區左上角顯示「誰看得到」圖示＋中文名稱（和縮圖同一組圖示，只給能管理檔案的人看）。

### App 內看 SVG、AI、zip 清單（杜杜龍 2026-12-17「可以照你的建議開始」）
- 程式在 `apps/mobile/src/features/locker/file-view.web.tsx`（手機 App 版是空的替身 `file-view.tsx`），全部在自己的網站內完成、不經過第三方。
- **SVG 向量圖**：把檔案讀下來，用「圖片」方式顯示（瀏覽器不會執行圖裡的程式碼）；預覽區直接顯示，按「放大看圖」全螢幕、下方拉桿 100%～800%。伺服器仍把 SVG 當下載檔回傳（安全考量不可改成直接顯示）。
- **AI 檔（Illustrator）**：當成 PDF 用同一個閱讀器看（`isPdfItem` 含 `.ai`）；存檔時沒勾「PDF 相容」的舊檔讀不出來，會顯示「請改按下載」。
- **zip 壓縮檔**：只讀檔案最後面的目錄（分段讀取，不下載整個檔），預覽區列前 40 個、按「看完整清單」看全部（最多 3000 個）；中文檔名先試 UTF-8、不行再試 Big5；加密的項目顯示鎖頭；Mac 的隱藏檔不列。只能看清單，不能單獨取出裡面的檔案。超過 4GB 的 zip（zip64）不支援，顯示圖示。
- 還沒做（下一批）：PSD、rar／7z／tar 清單（需要另外加開源套件）。
