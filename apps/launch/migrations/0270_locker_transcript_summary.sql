-- 逐字稿完成後由 AI 寫一段 200 字以內的摘要，顯示在檔案頁（杜杜龍 2026-12-17）。
-- summary_at＝上次嘗試寫摘要的時間（失敗的隔一段時間再試，不會每 10 分鐘重試）。
ALTER TABLE locker_transcripts ADD COLUMN summary TEXT NOT NULL DEFAULT '';
ALTER TABLE locker_transcripts ADD COLUMN summary_at TEXT NOT NULL DEFAULT '';
