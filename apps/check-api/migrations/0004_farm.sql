-- 農場遊戲風的後端功能（杜杜龍 2026-11-30）：分組方式、送禮提醒、農場日誌、展覽館、金幣與外觀商店、個人排行開關。

-- 分組方式：teacher＝老師指定；leader＝屋長（組長）邀請；self＝學員自選小屋。group_cap＝每組人數上限（NULL＝不限，床位數）。
ALTER TABLE activities ADD COLUMN group_mode TEXT NOT NULL DEFAULT 'teacher';
ALTER TABLE activities ADD COLUMN group_cap INTEGER;
-- 小屋排行榜是否顯示個人名次（預設不顯示，避免比較壓力）。
ALTER TABLE activities ADD COLUMN show_personal_rank INTEGER NOT NULL DEFAULT 0;

-- 送禮提醒（取代催繳通知）：同一個人每天最多送同一位組員一次。
CREATE TABLE gifts (
  id TEXT PRIMARY KEY,
  activity_id TEXT NOT NULL,
  from_member TEXT NOT NULL,
  to_member TEXT NOT NULL,
  day TEXT NOT NULL,   -- YYYY-MM-DD（台灣時間）
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (activity_id, from_member, to_member, day)
);

-- 農場日誌：每份繳交的送出、收回、退回、評分紀錄（只增不改）。
CREATE TABLE submission_log (
  id TEXT PRIMARY KEY,
  submission_id TEXT NOT NULL,
  activity_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  event TEXT NOT NULL,   -- submit／unsubmit／return／leader_ok／grade
  note TEXT NOT NULL DEFAULT '',
  points REAL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX submission_log_sub ON submission_log (submission_id, created_at);

-- 鎮上展覽館：老師挑選的範例作品（學員同活動都看得到，不顯示分數）。
CREATE TABLE showcase (
  submission_id TEXT PRIMARY KEY,
  activity_id TEXT NOT NULL,
  picked_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX showcase_activity ON showcase (activity_id);

-- 金幣帳本（任務獎勵；和成績分數完全分開，商店花金幣不扣成績）。reason＋ref 唯一：同一件事只領一次。
CREATE TABLE coin_ledger (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL,
  activity_id TEXT NOT NULL DEFAULT '',
  delta INTEGER NOT NULL,
  reason TEXT NOT NULL,
  ref TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (member_id, reason, ref)
);
CREATE INDEX coin_member ON coin_ledger (member_id);

-- 外觀商店已買的東西（跨活動共用）。equipped＝正在使用。
CREATE TABLE cosmetics (
  member_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  equipped INTEGER NOT NULL DEFAULT 0,
  bought_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (member_id, item_id)
);
