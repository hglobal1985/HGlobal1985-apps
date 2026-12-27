-- 同步 YouTube 清單指定「每週星期幾」自動同步（杜杜龍 2026-12-15）：-1＝不指定（照 sync_days 天數）；0＝星期日、1＝星期一…6＝星期六（台灣時間）。
ALTER TABLE youtube_syncs ADD COLUMN sync_weekday INTEGER NOT NULL DEFAULT -1;
