-- 我的最愛：會員自己的清單。一律公開，分享網址＝/會員編號/網址名稱。
CREATE TABLE lists (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL,
  title TEXT NOT NULL,
  sub TEXT NOT NULL DEFAULT '',
  slug TEXT NOT NULL,                      -- 網址名稱：同一個人不能重複（程式檢查）
  pos INTEGER NOT NULL DEFAULT 0,
  cover_json TEXT NOT NULL DEFAULT '{}',   -- 封面怎麼設的（packages/shared/src/walk/list.ts 的 ListCoverSet）
  show_card INTEGER NOT NULL DEFAULT 1,    -- 最上面放不放我的名片
  clicks INTEGER NOT NULL DEFAULT 0,       -- 點閱：主人自己看不算
  people INTEGER NOT NULL DEFAULT 0,       -- 不同的人
  shares INTEGER NOT NULL DEFAULT 0,
  copies INTEGER NOT NULL DEFAULT 0,       -- 別人複製成自己的
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX lists_member ON lists(member_id, pos);
CREATE TABLE list_items (
  id TEXT PRIMARY KEY,
  list_id TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,                      -- course lesson block series brand center person recipe photo file
  ref TEXT NOT NULL,
  on_course TEXT NOT NULL DEFAULT '',      -- 教材：從哪一門課的頁面加進來的
  note TEXT NOT NULL DEFAULT '',
  pos INTEGER NOT NULL DEFAULT 0,
  clicks INTEGER NOT NULL DEFAULT 0,
  at TEXT NOT NULL
);
CREATE UNIQUE INDEX list_items_one ON list_items(list_id, kind, ref);
CREATE TABLE list_visitors (               -- 誰看過：只存算不回去的代號，用來數不同的人
  list_id TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
  visitor TEXT NOT NULL,
  PRIMARY KEY (list_id, visitor)
) WITHOUT ROWID;
CREATE TABLE list_days (
  list_id TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  source TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (list_id, day, source)
) WITHOUT ROWID;
CREATE TABLE list_links (                  -- 以前分享出去的網址：舊網站的，和改網址名稱以前的（編號/網址名稱，小寫）
  path TEXT PRIMARY KEY,
  list_id TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE
) WITHOUT ROWID;
CREATE TABLE list_backdrops (              -- 清單封面的底圖：管理員上傳，會員只能挑
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  pic_key TEXT NOT NULL,
  pos INTEGER NOT NULL DEFAULT 0,
  by_id TEXT NOT NULL DEFAULT '',
  at TEXT NOT NULL
);
