-- 逐字稿每段多存一份「AI 原始聽寫」（杜杜龍 2026-12-16：Claude 整理文字可以隨時關掉，關掉就顯示原始聽寫）。
ALTER TABLE locker_transcript_parts ADD COLUMN raw TEXT NOT NULL DEFAULT '';
