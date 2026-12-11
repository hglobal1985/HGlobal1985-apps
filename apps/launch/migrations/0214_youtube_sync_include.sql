-- 同步 YouTube 清單「只匯入標題包含的文字」（杜杜龍 2026-12-11）：同一個播放清單依標題分給不同教材卡。空字串＝全部匯入。
ALTER TABLE youtube_syncs ADD COLUMN include_text TEXT NOT NULL DEFAULT '';
