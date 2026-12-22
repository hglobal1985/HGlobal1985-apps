-- 短影音分享預覽圖（杜杜龍 2026-12-22）：從短影音分享出去的連結，LINE 預覽卡用「這一段影片」的畫面，不用整支影片的預設縮圖。
-- 一堂教材＋一個開始秒數一張。state：work＝正在擷取、ok＝有圖、fail＝擷取失敗（預覽卡改用教材原本的封面，隔一段時間再試）。
CREATE TABLE IF NOT EXISTS reel_frames (
  lesson_id TEXT NOT NULL,
  start INTEGER NOT NULL,
  sec REAL NOT NULL,
  src TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'work',
  image_key TEXT,
  at INTEGER NOT NULL,
  PRIMARY KEY (lesson_id, start)
);
CREATE INDEX IF NOT EXISTS idx_reel_frames_at ON reel_frames (at);
CREATE INDEX IF NOT EXISTS idx_reel_frames_key ON reel_frames (image_key);
