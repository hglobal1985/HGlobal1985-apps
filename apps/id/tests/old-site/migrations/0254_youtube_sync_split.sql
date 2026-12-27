-- 同步 YouTube 清單「依月份分課」（杜杜龍 2026-12-15 選方案 2，銅章會議）：
-- split_monthly＝1 時，course_id 是「示範課程」；每支新影片依上傳月份放進同系列「名稱X年X月」那門課，沒有就照示範課程建一門新的（已上架）。
ALTER TABLE youtube_syncs ADD COLUMN split_monthly INTEGER NOT NULL DEFAULT 0;
