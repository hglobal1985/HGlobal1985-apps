-- YouTube 影片自動取得聲音的紀錄（杜杜龍 2026-12-17：後台設定頁要看得到每天用了幾次、最近成功或失敗的原因）。
CREATE TABLE yt_audio_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  day TEXT NOT NULL,
  item_id TEXT NOT NULL DEFAULT '',
  member_sub TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'fetch',
  ok INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  detail TEXT NOT NULL DEFAULT '',
  ms INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_yt_audio_log_day ON yt_audio_log(day, id);
