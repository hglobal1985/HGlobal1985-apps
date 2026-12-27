-- 功能開關（杜杜龍 2026-12-13）：新功能先上線但關著，由超級管理員在「設定 › 功能開關」決定開給誰（off 關閉／super 只有超級管理員／all 全部人）。
-- 反悔＝把開關關掉，不用重新部署。功能清單登記在程式（contract/ui-config.ts 的 FEATURE_FLAGS），這張表只存目前的開關狀態。
CREATE TABLE IF NOT EXISTS feature_flags (
  key TEXT PRIMARY KEY,
  mode TEXT NOT NULL DEFAULT 'off',
  updated_by TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
