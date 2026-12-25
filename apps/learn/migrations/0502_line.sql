-- LINE 官方帳號：會員綁定的 LINE（一位可以綁不只一個）。
CREATE TABLE line_binds (
  line_user_id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL,
  -- 現在掛在他 LINE 裡的圖文選單。
  menu_id TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
) WITHOUT ROWID;
CREATE INDEX line_binds_member ON line_binds(member_id);
