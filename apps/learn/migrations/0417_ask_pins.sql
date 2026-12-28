-- 「問 AI」的名單：每個人自己釘選的那幾位（杜杜龍 2026-12-28，最多五位）。target_id 和 asks 的一樣是上台的人的編號。
CREATE TABLE ask_pins (
  member_id TEXT NOT NULL,
  target_id TEXT NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (member_id, target_id)
) WITHOUT ROWID;
