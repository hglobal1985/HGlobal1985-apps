-- LINE 存好的訊息下面的「收回」按鈕、課表／EDM 按一下上架（杜杜龍 2026-12-16，規則見 docs/rules/line-locker.md）。
-- line_undo：每一次可以收回的動作（存進儲存櫃的一批、上架的課表／EDM）。只有傳的那個 LINE 帳號、在收回期限內（設定 › LINE 收回設定，預設 30 天）可以收回。
CREATE TABLE IF NOT EXISTS line_undo (
  id TEXT PRIMARY KEY,
  line_user_id TEXT NOT NULL,
  member_sub TEXT NOT NULL,
  kind TEXT NOT NULL,                 -- save＝存進儲存櫃；publish＝上架課表／EDM
  label TEXT NOT NULL DEFAULT '',     -- 給人看的「收回什麼」，例：3 張照片
  data TEXT NOT NULL DEFAULT '{}',    -- JSON：items＝儲存櫃檔案編號；pubs＝上架紀錄（收回用）
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  undone_at TEXT,
  purged INTEGER NOT NULL DEFAULT 0   -- 1＝收回期限已過、被換掉的舊課表圖已清掉
);
CREATE INDEX IF NOT EXISTS idx_line_undo_created ON line_undo(created_at);
-- line_offers：AI 認出「像課表／EDM」時在回覆裡多問的「要不要上架」（中心管理者才有）。
CREATE TABLE IF NOT EXISTS line_offers (
  id TEXT PRIMARY KEY,
  batch TEXT NOT NULL,
  line_user_id TEXT NOT NULL,
  member_sub TEXT NOT NULL,
  item_id TEXT NOT NULL,
  kind TEXT NOT NULL,                 -- schedule｜edm
  center_key TEXT NOT NULL,
  center_label TEXT NOT NULL,
  ym TEXT NOT NULL DEFAULT '',
  event_date TEXT,
  status TEXT NOT NULL DEFAULT 'offer', -- offer｜done｜no
  undo_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_line_offers_batch ON line_offers(batch);
CREATE INDEX IF NOT EXISTS idx_line_offers_item ON line_offers(item_id);
-- member_art_rights：會員打開 App 時記下「可以管理哪個中心的課表／EDM」（LINE 那邊沒有登入，用這份判斷）。
CREATE TABLE IF NOT EXISTS member_art_rights (
  sub TEXT PRIMARY KEY,
  center_key TEXT NOT NULL DEFAULT '',
  center_label TEXT NOT NULL DEFAULT '',
  can_art INTEGER NOT NULL DEFAULT 0,
  admin INTEGER NOT NULL DEFAULT 0,
  name TEXT NOT NULL DEFAULT '',
  avatar_url TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
