-- 陪伴夥伴：誰同意讓誰看到自己學到哪裡。一列＝「member_id 的學習進度，mate_id 看不看得到」。
-- 誰帶誰不存在這裡，一律問名冊：不再是他帶的人，就算同意過也看不到。
CREATE TABLE companions (
  member_id TEXT NOT NULL,             -- 被陪的人
  mate_id TEXT NOT NULL,               -- 陪他的人（他的上手）
  state TEXT NOT NULL CHECK (state IN ('ask', 'ok', 'no')),  -- 問了還沒回答、同意、不要
  at TEXT NOT NULL,                    -- 最近一次問、同意、收回的時間
  PRIMARY KEY (member_id, mate_id)
) WITHOUT ROWID;
CREATE INDEX companions_mate ON companions(mate_id);

CREATE TABLE flowers (                 -- 送花鼓勵：同一位一天只能送一朵
  to_id TEXT NOT NULL,
  from_id TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 1,        -- 一共送過幾朵
  day TEXT NOT NULL,                   -- 最近一次是哪一天（台灣日期）
  PRIMARY KEY (to_id, from_id)
) WITHOUT ROWID;
CREATE INDEX flowers_from ON flowers(from_id);
