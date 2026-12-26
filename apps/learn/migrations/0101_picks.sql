-- 個人頁上主推的清單和課程（會員自己挑，最多各 6 個）
CREATE TABLE member_picks (
  member_id TEXT NOT NULL,
  kind      TEXT NOT NULL CHECK (kind IN ('list', 'course')),
  ref       TEXT NOT NULL,                       -- 清單編號／課程編號；內容刪掉了就不顯示，下次存的時候會清掉
  pos       INTEGER NOT NULL,
  at        TEXT NOT NULL,
  PRIMARY KEY (member_id, kind, ref)
) WITHOUT ROWID;
