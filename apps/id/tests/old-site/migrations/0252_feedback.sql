-- 問題回報（杜杜龍 2026-12-15）：會員在任何一頁按「回報」，背景存畫面截圖、文字說明、錄音與當下的頁面資料。
-- 截圖與錄音存 R2（feedback/…），處理完 90 天後自動清掉檔案（文字紀錄保留）。
CREATE TABLE IF NOT EXISTS feedback_reports (
  id TEXT PRIMARY KEY,
  member_sub TEXT NOT NULL,
  member_name TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'problem',   -- problem＝問題（錯誤、異常）、idea＝建議
  body TEXT NOT NULL DEFAULT '',          -- 會員打的說明
  page TEXT NOT NULL DEFAULT '',          -- 回報當下的頁面路徑
  info TEXT NOT NULL DEFAULT '{}',        -- 自動附上的資料（裝置、螢幕、版本、模式…，JSON）
  shot_key TEXT,                          -- 畫面截圖（R2）
  audio_key TEXT,                         -- 錄音（R2）
  audio_type TEXT,
  audio_text TEXT,                        -- 錄音自動轉成的文字
  status TEXT NOT NULL DEFAULT 'new',     -- new 待處理、doing 處理中、done 已解決、skip 不處理
  reply TEXT NOT NULL DEFAULT '',         -- 處理說明（已解決時一起通知回報人）
  handled_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_feedback_reports_status ON feedback_reports(status, created_at);
CREATE INDEX IF NOT EXISTS idx_feedback_reports_member ON feedback_reports(member_sub, created_at);
-- 有新回報時要通知誰：超級管理員打開「問題回報」頁就自動登記，可在該頁關掉。
CREATE TABLE IF NOT EXISTS feedback_watchers (
  sub TEXT PRIMARY KEY,
  notify INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
