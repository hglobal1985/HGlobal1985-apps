-- LINE 傳來的影片、語音附帶的長度（毫秒），存進儲存櫃時寫成 duration_sec（杜杜龍 2026-12-16：影片、音檔顯示幾分幾秒）。
ALTER TABLE line_inbox ADD COLUMN duration_ms INTEGER NOT NULL DEFAULT 0;
