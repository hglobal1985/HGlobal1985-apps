-- 逐字稿時間軸（杜杜龍 2026-12-16）：每一段（一分鐘）裡每一句的起訖秒數，播放時當 CC 字幕用。
-- segs＝JSON 陣列 [[開始秒, 結束秒, "文字"], …]，秒數從這一段的開頭算起；空字串＝舊資料沒有時間軸（要重做才有）。
ALTER TABLE media_tr_parts ADD COLUMN segs TEXT NOT NULL DEFAULT '';
