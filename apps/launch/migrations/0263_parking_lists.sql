-- 停車場清單（杜杜龍 2026-12-16）：附近好幾個中心共用的停車場打包成一份清單；中心選清單就帶入，步行分鐘各中心自己填。
CREATE TABLE IF NOT EXISTS parking_lists (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  entries TEXT NOT NULL DEFAULT '',       -- 換行分隔，每筆「名稱｜網址」（網址可省略）
  sort INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
-- 中心目前用哪一份清單（空白＝自己編輯）；清單改了，用它的中心自動更新名稱與網址，步行分鐘保留。
ALTER TABLE center_info ADD COLUMN parking_list TEXT NOT NULL DEFAULT '';
