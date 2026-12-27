-- 中央直接回答「是不是寰宇」（串接指令 2026-12-16.1，杜杜龍 2026-12-16）：長期存結果，事件與每日凌晨重查。
-- hglobal：1＝寰宇、0＝確定不是、NULL＝資料不足；identity＝中央回的身份（只存代碼／名稱，不存其他 Amway 資料）。
CREATE TABLE IF NOT EXISTS member_hglobal (
  member_sub TEXT PRIMARY KEY,
  hglobal INTEGER,
  identity TEXT,
  checked_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
-- 移除行動大學自己的判斷記憶（寰宇系統清單、會員自選「非安麗會員」），改由中央回答。
DELETE FROM ui_settings WHERE key = 'hglobal_systems' OR key LIKE 'non_amway:%';
