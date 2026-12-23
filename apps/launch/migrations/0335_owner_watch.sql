-- 重複影片由杜杜龍決定（杜杜龍 2026-12-23：「下次遇到重複的，一樣上架，但是後台有一個管理頁面，讓我手動決定，是否要合併，要保留哪一邊」）。
-- 一列＝兩筆教材是同一支影片。id＝兩個教材編號排序後用「|」接起來；status：open 等決定、both 兩支都保留、merged 已合併。
-- merged 的列要永久留著：drop_video＋drop_course 記得「這門課已經決定不要這一支」，清單同步才不會又匯入一次。
CREATE TABLE video_dups (
  id TEXT PRIMARY KEY,
  lesson_a TEXT NOT NULL,
  lesson_b TEXT NOT NULL,
  why TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open',
  keep_id TEXT NOT NULL DEFAULT '',
  drop_video TEXT NOT NULL DEFAULT '',
  drop_course TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  decided_at TEXT,
  decided_by TEXT NOT NULL DEFAULT ''
);
CREATE INDEX idx_video_dups_status ON video_dups (status, created_at);

-- 主動提醒（杜杜龍 2026-12-23：「只要有發生，要主動透過站內的聊天通知我」；core/owner-watch.ts）。
-- owner_alerts：通知過的項目，同一件事只通知一次。kind＝哪一種；k＝那一筆的固定編號（每月額度帶月份，換一個月會再通知）。
-- seen_at＝最近一次檢查還在的時間：額度、異常消失超過 24 小時才刪掉這一列，之後又發生就會再通知一次。
CREATE TABLE owner_alerts (
  kind TEXT NOT NULL,
  k TEXT NOT NULL,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  seen_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (kind, k)
);
-- 每一種最近一次檢查的結果（「設定 › 主動提醒」直接讀）：n＝目前有幾件、note＝說明、off＝1 不通知、notified_at＝上次通知時間。
CREATE TABLE owner_watch (
  kind TEXT PRIMARY KEY,
  n INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  off INTEGER NOT NULL DEFAULT 0,
  checked_at TEXT,
  notified_at TEXT
);
-- 只會發生在當下、資料庫裡沒有狀態可查的異常（寄信失敗、Claude 金鑰被拒絕）：發生時記一筆，n＝24 小時內累計幾次。
CREATE TABLE owner_incidents (
  kind TEXT PRIMARY KEY,
  note TEXT NOT NULL DEFAULT '',
  n INTEGER NOT NULL DEFAULT 1,
  at TEXT NOT NULL
);
-- 主動提醒只發給超級管理員：is_admin 包含總部秘書，另外記一欄（登入、打開 App 時更新）。
ALTER TABLE member_contacts ADD COLUMN is_super INTEGER NOT NULL DEFAULT 0;
