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
