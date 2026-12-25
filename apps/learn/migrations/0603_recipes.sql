-- 食譜。照片在 photos（kind = 'recipe'），第一張就是封面。
CREATE TABLE recipe_kinds (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  pos INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE recipes (
  id TEXT PRIMARY KEY,
  no INTEGER UNIQUE,                       -- 短網址 /icook/001 的號碼：第一次送出時領，永遠不變
  title TEXT NOT NULL,
  kind_id TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT 'draft',     -- draft 還在寫／wait 等審核／on 看得到
  why TEXT NOT NULL DEFAULT '',            -- 退回來重寫的原因
  told TEXT NOT NULL DEFAULT 'draft',      -- 已經通知到哪個狀態（工作重做也不會通知兩次）
  by_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX recipes_state ON recipes(state, created_at);
CREATE INDEX recipes_by ON recipes(by_id);
