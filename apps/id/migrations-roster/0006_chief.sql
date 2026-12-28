-- 多一種職務「總編輯」（chief）：所屬中心的全部權限（杜杜龍 2026-12-28）。
-- 可以放哪些職務寫在資料表的限制裡，改不動，只能換一張新的表、把資料原樣搬過去。
-- 舊版程式照樣讀得到、寫得進原本的八種。
CREATE TABLE roles_new (
  member_id TEXT NOT NULL,
  role      TEXT NOT NULL CHECK (role IN ('super_admin', 'secretary', 'reviewer', 'president', 'chief', 'course', 'sound', 'ticket', 'activity')),
  unit      TEXT NOT NULL DEFAULT '',
  at        TEXT NOT NULL,
  by_id     TEXT,
  PRIMARY KEY (member_id, role, unit)
) WITHOUT ROWID;
INSERT INTO roles_new (member_id, role, unit, at, by_id) SELECT member_id, role, unit, at, by_id FROM roles;
DROP TABLE roles;
ALTER TABLE roles_new RENAME TO roles;
CREATE INDEX roles_role ON roles (role, unit);
