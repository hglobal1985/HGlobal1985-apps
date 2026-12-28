-- 會員自己上傳的 Am-Card 行動條碼（杜杜龍 2026-12-28）：只留條碼裡的字，截圖不上傳、不保存。只有他自己看得到。
CREATE TABLE am_cards (
  member_id TEXT PRIMARY KEY,
  text      TEXT NOT NULL,
  at        TEXT NOT NULL
) WITHOUT ROWID;
-- 掃到 Am-Card 的條碼時找是哪一位
CREATE INDEX am_cards_text ON am_cards (text);
