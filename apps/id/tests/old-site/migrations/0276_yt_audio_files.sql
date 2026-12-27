-- YouTube 影片的聲音檔永久保存並綁定影片編號（杜杜龍 2026-12-17 永久規定：從 YouTube 轉出來的聲音檔永遠不刪）。
-- 一支影片一列；之後背景播放（縮小畫面時改播這個聲音）、再次分析說話人都用這一份，不必再向外部服務要。
CREATE TABLE IF NOT EXISTS yt_audio_files (
  video_id TEXT PRIMARY KEY,
  r2_key TEXT NOT NULL,
  bytes INTEGER NOT NULL DEFAULT 0,
  seconds INTEGER NOT NULL DEFAULT 0,
  mime TEXT NOT NULL DEFAULT 'audio/mpeg',
  created_at TEXT NOT NULL DEFAULT '',
  used_at TEXT NOT NULL DEFAULT ''
);
