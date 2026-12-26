-- 問 AI（問上台的人、問影片、問整堂課是同一套），和每一段影片的重點卡、三題小測驗。
CREATE TABLE asks (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,                      -- person 人、lesson 影片、course 整堂課
  target_id TEXT NOT NULL,                 -- 人物編號／播放編號／課程編號
  member_id TEXT NOT NULL,                 -- 誰問的；沒登入的是 guest:…
  follows TEXT,                            -- 接著自己的哪一題問的
  question TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'work',      -- work 正在回答、done、failed
  answer TEXT NOT NULL DEFAULT '',
  cites_json TEXT NOT NULL DEFAULT '[]',   -- 出處：哪一筆、第幾秒、那一句
  uses_json TEXT NOT NULL DEFAULT '[]',    -- 這幾筆都看得到的人，才看得到這一題
  more TEXT NOT NULL DEFAULT '',           -- 建議接著問什麼
  why TEXT NOT NULL DEFAULT '',            -- 沒有成功的原因
  at TEXT NOT NULL,
  done_at TEXT
) WITHOUT ROWID;
CREATE INDEX asks_on ON asks(kind, target_id, at);
CREATE INDEX asks_by ON asks(member_id, at);
CREATE INDEX asks_open ON asks(at) WHERE state <> 'done';

CREATE TABLE lesson_cards (
  play_id TEXT PRIMARY KEY,                -- 播放編號：同一段影片放在好幾門課裡，共用一份
  state TEXT NOT NULL DEFAULT 'work',      -- work 正在做、done、failed
  points_json TEXT NOT NULL DEFAULT '[]',
  quiz_json TEXT NOT NULL DEFAULT '[]',
  why TEXT NOT NULL DEFAULT '',
  ver INTEGER NOT NULL DEFAULT 0,
  by_id TEXT NOT NULL,                     -- 誰請 AI 做的（算他的次數）
  at TEXT NOT NULL,                        -- 什麼時候開始做的
  edit_id TEXT,                            -- 最後誰改過
  edit_at TEXT
) WITHOUT ROWID;
CREATE INDEX lesson_cards_open ON lesson_cards(at) WHERE state = 'work';
