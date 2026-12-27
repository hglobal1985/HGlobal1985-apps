-- 教材觀看次數補上過去的紀錄（杜杜龍 2026-12-22 回報「滑到好幾次了，觀看次數卻是 0」）：
-- 觀看次數改成「以教材統計」（page_views kind='lesson'）之後是從 0 開始算，過去的不見了。
-- 補上：①短影音會員停留滿 3 秒的紀錄（reel_events dwell，每筆算一次）②課程頁看過這一支的會員（lesson_watch，每人一次）。
-- 訪客過去的觀看沒有逐支記錄，補不回來。
INSERT INTO page_views (kind, key, total)
SELECT 'lesson', id, SUM(n) FROM (
  SELECT lesson_id AS id, COUNT(*) AS n FROM reel_events WHERE kind = 'dwell' AND sec >= 3 GROUP BY lesson_id
  UNION ALL
  SELECT lesson_id AS id, COUNT(*) AS n FROM lesson_watch GROUP BY lesson_id
) WHERE id IN (SELECT id FROM lessons) GROUP BY id
ON CONFLICT(kind, key) DO UPDATE SET total = total + excluded.total;
