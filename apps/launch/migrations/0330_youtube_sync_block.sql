-- 同步 YouTube 清單可以指定「放進哪個區塊」（杜杜龍 2026-12-22：在區塊裡按新增教材匯入的清單，影片要放進那個區塊）：空字串＝不放區塊（照舊）。
ALTER TABLE youtube_syncs ADD COLUMN block_id TEXT NOT NULL DEFAULT '';
