-- 全站統計總覽（杜杜龍 2026-12-22）：每天有誰用過網站（台灣日期），算「今日登入人數」「使用人數」。
-- who：會員＝會員編號；訪客＝裝置與網路的雜湊（不存 IP、不記個資），member=0。杜杜龍本人的操作不記。
CREATE TABLE IF NOT EXISTS daily_active (
  day TEXT NOT NULL,
  who TEXT NOT NULL,
  member INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, who)
);
CREATE INDEX IF NOT EXISTS daily_active_member ON daily_active (member, day);
-- 補上過去的會員活動（短影音、看課程、完成教材、按讚、留言），只算得到會員，訪客補不回來。
INSERT OR IGNORE INTO daily_active (day, who, member)
SELECT DISTINCT date(t, '+8 hours'), s, 1 FROM (
  SELECT at AS t, sub AS s FROM reel_events WHERE sub NOT LIKE 'g:%' AND sub <> ''
  UNION ALL SELECT updated_at, member_sub FROM lesson_watch
  UNION ALL SELECT completed_at, member_sub FROM lesson_progress
  UNION ALL SELECT created_at, member_sub FROM lesson_likes
  UNION ALL SELECT created_at, member_sub FROM course_comments
) WHERE t IS NOT NULL AND s IS NOT NULL AND s <> ''
  AND s NOT IN (SELECT member_sub FROM member_contacts WHERE is_admin = 1);
