-- 全站設定（杜杜龍 2026-12-02）：目前存「等級升級規則」（key = level_rules，value = JSON）。超級管理員在「我的」頁›管理›等級規則修改。
CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
