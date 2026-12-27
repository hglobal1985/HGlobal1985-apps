-- 「問 AI 某某」還沒有人問過時的建議問題：照他自己講過的內容，講得最多的幾件事（杜杜龍 2026-12-27）。
CREATE TABLE ask_starts (
  person_id TEXT PRIMARY KEY,              -- 上台的人（同一個人有好幾個編號時，用排最前面的那一個）
  said TEXT NOT NULL,                      -- 讀的是哪幾支（內容編號）；多了新的分享才重新整理
  list_json TEXT NOT NULL DEFAULT '[]',    -- [{q 問題, play 主要在哪一支講的}]，講得多的在前面
  tries INTEGER NOT NULL DEFAULT 0,        -- 這幾支試了幾次還沒成功
  at TEXT NOT NULL
) WITHOUT ROWID;
