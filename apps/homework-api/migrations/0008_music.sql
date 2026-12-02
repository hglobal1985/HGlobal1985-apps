-- 遊戲背景音樂（杜杜龍 2026-12-02）：超級管理員在「管理員」頁上傳音檔，檔案存 R2（music/<id>），這裡只存清單；所有人隨機播放，音量固定原曲的 20%。
CREATE TABLE IF NOT EXISTS music_tracks (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  r2_key TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size INTEGER NOT NULL,
  created_by TEXT,
  created_at TEXT NOT NULL
);
