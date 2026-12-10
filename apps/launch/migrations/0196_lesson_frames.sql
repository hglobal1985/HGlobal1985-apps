-- 影片固定縮圖（杜杜龍 2026-12-10）：YouTube／Mux 影片有指定開始時間（或縮圖秒數）時，自動擷取那一秒的畫面存進 R2，
-- 當作這支影片永久的縮圖（縮圖分頁、章節列、個人頁、我的清單、播放器模糊背景、通知欄封面共用）。
-- frame_key＝R2 檔案（lesson/frame/…）；frame_src＝這張圖是哪支影片哪一秒（「類型:影片編號@秒數」），換了影片或秒數就重新擷取；
-- 擷取失敗記成「!類型:影片編號@秒數#時間」，6 小時後再試。
ALTER TABLE lessons ADD COLUMN frame_key TEXT;
ALTER TABLE lessons ADD COLUMN frame_src TEXT;
