-- 編輯工作室（負責：4 編）

CREATE TABLE course_edits (            -- 每一次發布改了什麼：復原、看舊版本、恢復都用它
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  ver INTEGER NOT NULL,                -- 發布之後是第幾版（兩個人同時發布時，後到的會撞號、重新合一次）
  edits_json TEXT NOT NULL,            -- 路徑 → [原本, 現在]（packages/shared/src/studio.ts）
  lines_json TEXT NOT NULL,            -- 給人看的，一行一件
  note TEXT NOT NULL DEFAULT '',       -- 復原、恢復舊版本
  by_id TEXT NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (course_id, ver)
);
CREATE INDEX course_edits_at ON course_edits(at);

ALTER TABLE courses ADD COLUMN trashed_at TEXT; -- 丟進回收桶的時間；30 天後才真的刪
ALTER TABLE courses ADD COLUMN told_at TEXT;    -- 上次通知「有新內容」的時間（六小時內不再通知）
CREATE INDEX courses_trashed ON courses(trashed_at) WHERE trashed_at IS NOT NULL;
ALTER TABLE brands ADD COLUMN updated_at TEXT NOT NULL DEFAULT ''; -- 兩個人同時改品牌時用來比對
