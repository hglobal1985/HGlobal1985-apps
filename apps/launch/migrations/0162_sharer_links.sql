-- 分享者（講師）與會員綁定（杜杜龍 2026-12-06）：課程裡的分享者是打字的名字，這張表把「名字」綁到一位會員。
-- 綁一次，所有同名的課程一起生效（name_key＝去空白、轉小寫的名字）。綁定後：本人免審核看自己分享過的那門課全部教材、課程頁出現「我的成功之路」。
-- 只存名字與會員編號（sub）、會員顯示名稱；不存任何 Amway 資料。
CREATE TABLE IF NOT EXISTS sharer_links (
  name_key TEXT PRIMARY KEY,
  sharer_name TEXT NOT NULL,
  member_sub TEXT NOT NULL,
  member_name TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_sharer_links_member ON sharer_links(member_sub);
