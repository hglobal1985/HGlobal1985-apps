-- 自己把某個人歸到「好友／中心／上線／下線」分類（杜杜龍 2026-12-22：名單長按）。只影響自己看到的分類，不是真正的上下線關係。
CREATE TABLE IF NOT EXISTS chat_tags (
  sub TEXT NOT NULL,
  other_sub TEXT NOT NULL,
  tags INTEGER NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (sub, other_sub)
) WITHOUT ROWID;
