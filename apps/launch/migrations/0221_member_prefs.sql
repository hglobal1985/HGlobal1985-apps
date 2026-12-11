-- 會員個人的畫面偏好（杜杜龍 2026-12-11）：存在雲端，所有裝置同步。目前只有「我」頁的 4 個快捷按鈕（me_quick＝格子代碼的 JSON 陣列）。
CREATE TABLE member_prefs (
  member_sub TEXT PRIMARY KEY,
  me_quick TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
