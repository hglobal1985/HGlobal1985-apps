-- 學習成就：徽章（後台可以增減）、誰拿到了、用過哪些功能；每天做到了什麼。
CREATE TABLE badges (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  about TEXT NOT NULL DEFAULT '',
  icon TEXT NOT NULL DEFAULT '',           -- 圖案代號；@amway＝安麗標誌
  kind TEXT NOT NULL,                      -- 條件種類（packages/shared/src/walk/badge.ts）
  goal INTEGER NOT NULL DEFAULT 1,         -- 要做到多少
  unit TEXT NOT NULL DEFAULT '',
  target TEXT NOT NULL DEFAULT '',         -- 指定的東西：功能代碼，或課程、教材、系列的編號
  level INTEGER NOT NULL DEFAULT 1,        -- 難易：1 簡單／2 普通／3 困難
  active INTEGER NOT NULL DEFAULT 1,
  pos INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE member_badges (               -- 拿到了就不收回
  member_id TEXT NOT NULL,
  badge_id TEXT NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (member_id, badge_id)
) WITHOUT ROWID;
CREATE INDEX member_badges_badge ON member_badges(badge_id);
CREATE TABLE feature_uses (
  member_id TEXT NOT NULL,
  feature TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 1,
  at TEXT NOT NULL,                        -- 第一次用
  PRIMARY KEY (member_id, feature)
) WITHOUT ROWID;
CREATE TABLE day_done (                    -- 今天做到了什麼：澆水簽到、看課表、分享…（三件小事用）
  member_id TEXT NOT NULL,
  day TEXT NOT NULL,
  what TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 1,
  at TEXT NOT NULL,
  PRIMARY KEY (member_id, day, what)
) WITHOUT ROWID;
