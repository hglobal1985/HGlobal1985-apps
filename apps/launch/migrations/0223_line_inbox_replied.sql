-- LINE 同一批訊息只回覆一次（杜杜龍 2026-12-12）：記下哪些訊息已經在回覆裡交代過結果。
ALTER TABLE line_inbox ADD COLUMN replied INTEGER NOT NULL DEFAULT 0;
UPDATE line_inbox SET replied = 1;
