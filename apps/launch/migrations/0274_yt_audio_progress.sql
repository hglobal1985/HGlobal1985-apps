-- 自動取得聲音的即時進度（杜杜龍 2026-12-17：等待時要看得到百分比）。取得結束（成功或失敗）就刪掉那一列。
CREATE TABLE IF NOT EXISTS yt_audio_progress (
  item_id TEXT PRIMARY KEY,
  pct INTEGER NOT NULL DEFAULT 0,
  stage TEXT NOT NULL DEFAULT '',
  at TEXT NOT NULL DEFAULT ''
);
