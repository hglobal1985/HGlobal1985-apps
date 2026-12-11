-- 每張同步清單可以自己設定「要不要自動同步」與「多久同步一次」（杜杜龍 2026-12-11）。
-- auto_sync：1＝自動同步、0＝只手動；sync_days：幾天自動同步一次（預設 7＝每週）。
ALTER TABLE youtube_syncs ADD COLUMN auto_sync INTEGER NOT NULL DEFAULT 1;
ALTER TABLE youtube_syncs ADD COLUMN sync_days INTEGER NOT NULL DEFAULT 7;
-- 開頭的國字數字改成阿拉伯數字（杜杜龍 2026-12-11：「二十一：…」→「21：…」）；1＝要轉。
ALTER TABLE youtube_syncs ADD COLUMN arabic_num INTEGER NOT NULL DEFAULT 0;
