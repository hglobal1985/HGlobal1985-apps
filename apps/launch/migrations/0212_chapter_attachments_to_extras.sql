-- 章節統一成教材後（0211）的補救（杜杜龍 2026-12-11 回報「銅章會議、翡翠達標班影片變成下載檔」）：
-- 舊章節掛在 lesson_attachments 的投影片，以前只是附件；統一後被當成教材本體，整列變成下載檔案。
-- 有影音（非 demo、有 media_ref）的教材，舊附件表裡不是同一支影片（youtube／vimeo）的項目，一律搬到新版附件 lesson_extras。
INSERT INTO lesson_extras (id, lesson_id, course_id, name, kind, r2_key, link_url, att_type, size, content_type, position, created_by, created_at)
SELECT a.id, a.lesson_id, a.course_id, a.name, a.kind, a.r2_key, a.link_url, a.att_type, a.size, a.content_type,
       (SELECT COALESCE(MAX(e.position), 0) FROM lesson_extras e WHERE e.lesson_id = a.lesson_id) + 1, a.created_by, a.created_at
FROM lesson_attachments a JOIN lessons l ON l.id = a.lesson_id
WHERE l.kind <> 'section' AND l.media_type <> 'demo' AND l.media_ref IS NOT NULL AND a.att_type NOT IN ('youtube', 'vimeo')
  AND a.id NOT IN (SELECT id FROM lesson_extras);
DELETE FROM lesson_attachments WHERE id IN (SELECT id FROM lesson_extras);
