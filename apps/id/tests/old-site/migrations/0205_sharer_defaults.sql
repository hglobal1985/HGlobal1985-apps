-- 沒綁定會員的上台者（非會員）的預設基本資料（杜杜龍 2026-12-10）：超級管理員在人物頁點名字或獎銜就能改，
-- 欄位和會員基本資料共用模組一樣（真實姓名、職稱、加入年份、獎銜、系統、中心、上手白金、上手鑽石、會後會、非 Amway 會員）。
-- 以上台者名字的比對鍵（name_key）為主鍵；改名時跟著搬。綁定會員之後一律以會員中心的資料為準，這裡的資料不再使用。
CREATE TABLE IF NOT EXISTS sharer_defaults (
  name_key TEXT PRIMARY KEY,
  data TEXT NOT NULL DEFAULT '{}',
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
