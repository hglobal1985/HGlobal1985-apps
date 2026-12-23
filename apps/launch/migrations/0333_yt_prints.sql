-- YouTube 影片的「身分資料」（杜杜龍 2026-12-23：清單同步要排除重複，相同影片只能匯入一次）：精確秒數、原始標題、三張自動截圖的指紋。
-- 只是查過就記下來的快取，整張清掉也沒關係（下次同步會重查）。秒數 0＝查不到（私人／已刪除）。
CREATE TABLE yt_prints (
  video_id TEXT PRIMARY KEY,
  seconds INTEGER NOT NULL DEFAULT 0,
  title TEXT NOT NULL DEFAULT '',
  stills TEXT NOT NULL DEFAULT ''
);
CREATE INDEX idx_yt_prints_seconds ON yt_prints (seconds);
