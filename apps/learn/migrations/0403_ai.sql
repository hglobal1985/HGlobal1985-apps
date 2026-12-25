-- AI：全站額度、失敗次數、花費、付費同意、同一段聲音只轉一次、會員一天用幾次（負責：4 編）

CREATE TABLE ai_usage (                -- 全站每天用掉幾點；日期照免費額度的時鐘（台灣早上八點換日）
  day TEXT PRIMARY KEY,
  neurons REAL NOT NULL DEFAULT 0,     -- 免費額度這一份
  paid REAL NOT NULL DEFAULT 0,        -- 杜杜龍看過金額同意的那一份
  warn_at TEXT NOT NULL DEFAULT '',    -- 用到八成、用完：各記一次時間，通知靠它不重複
  full_at TEXT NOT NULL DEFAULT ''
) WITHOUT ROWID;

CREATE TABLE ai_job_days (             -- 今天的額度是哪一項工作用掉的（後台「AI 中心」）
  day TEXT NOT NULL,
  job TEXT NOT NULL,                   -- packages/shared/src/ai-models.ts 的 AI_JOBS
  n INTEGER NOT NULL DEFAULT 0,
  neurons REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (day, job)
) WITHOUT ROWID;

CREATE TABLE ai_tries (                -- 同一件工作失敗幾次（最多再試三次；成功就刪掉）
  item TEXT PRIMARY KEY,
  n INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  at TEXT NOT NULL
) WITHOUT ROWID;

CREATE TABLE ai_spend (                -- Claude 每個月花多少（百萬分之一美元）
  month TEXT PRIMARY KEY,
  micro_usd INTEGER NOT NULL DEFAULT 0
) WITHOUT ROWID;

CREATE TABLE ai_grants (               -- 「需付費」：杜杜龍看過最高金額才同意的一次，用到就停
  id TEXT PRIMARY KEY,
  by_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'quoted', -- quoted 報價中 active 進行中 spent 用到上限 done 做完
  files INTEGER NOT NULL,
  minutes INTEGER NOT NULL,
  max_neurons INTEGER NOT NULL,
  used REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  approved_at TEXT NOT NULL DEFAULT '',
  until_at TEXT NOT NULL DEFAULT ''
) WITHOUT ROWID;
CREATE INDEX ai_grants_open ON ai_grants (status, until_at);
CREATE TABLE ai_grant_items (          -- 這份同意包含哪些；不在裡面的不能用這筆錢
  item TEXT NOT NULL,
  grant_id TEXT NOT NULL,
  PRIMARY KEY (item, grant_id)
) WITHOUT ROWID;
CREATE INDEX ai_grant_items_by ON ai_grant_items (grant_id);

CREATE TABLE ai_speech (               -- 一模一樣的聲音只轉一次：內容的指紋 → 文字放在哪裡
  hash TEXT PRIMARY KEY,
  state TEXT NOT NULL DEFAULT 'busy',  -- busy 正在轉 done 轉好了
  src TEXT NOT NULL DEFAULT '',
  part INTEGER NOT NULL DEFAULT 0,
  at TEXT NOT NULL
) WITHOUT ROWID;

CREATE TABLE ai_uses (                 -- 會員今天用了幾次（台灣日期）；種類見 packages/shared/src/ai.ts
  day TEXT NOT NULL,
  member_id TEXT NOT NULL,             -- 沒登入的是 guest:…
  kind TEXT NOT NULL,
  n REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (day, member_id, kind)
) WITHOUT ROWID;
CREATE TABLE ai_extras (               -- 單獨給某一位的：每天多幾次；-1＝不限
  member_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  n INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  by_id TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (member_id, kind)
) WITHOUT ROWID;
