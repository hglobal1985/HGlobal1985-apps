-- 標籤申請（杜杜龍 2026-12-21）：不是超級管理員的管理員在「貼標籤」面板申請新增品牌／分類標籤，超級管理員審核。
CREATE TABLE IF NOT EXISTS tag_requests (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,              -- brand＝品牌、cat＝分類
  name TEXT NOT NULL,              -- 要新增的標籤名稱
  source TEXT NOT NULL DEFAULT '', -- 從哪一個教材來源（檔案名稱）提出的
  by_sub TEXT NOT NULL,
  by_name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending', -- pending／approved／rejected
  tag_id TEXT,
  created_at INTEGER NOT NULL,
  decided_at INTEGER,
  decided_by TEXT
);
CREATE INDEX IF NOT EXISTS tag_requests_status ON tag_requests (status, created_at);
