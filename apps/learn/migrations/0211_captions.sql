-- 字幕樣式跟著帳號走：換一支手機打開也一樣（負責：2 看）

CREATE TABLE cc_styles (
  member_id TEXT PRIMARY KEY,
  style_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
) WITHOUT ROWID;
