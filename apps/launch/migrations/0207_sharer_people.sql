-- 上台者名字 → 中央「非會員人名簿」person_id 對照（串接指令 2026-12-11.7，三、22；杜杜龍 2026-12-11）。
-- 未註冊上台者的基本資料（真實姓名、職稱、獎銜、系統、中心、上手…）改存中央人名簿，行動大學只記這張對照；改名時跟著搬。
CREATE TABLE IF NOT EXISTS sharer_people (
  name_key TEXT PRIMARY KEY,
  person_id TEXT NOT NULL,
  sharer_name TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS sharer_people_person ON sharer_people (person_id);
