-- 上台者的身分（杜杜龍 2026-12-21）：完整版影片的上台者＝主持人，記成 'host'，以後可以篩選「主持人」。其他教材＝NULL（一般上台者）。
ALTER TABLE lessons ADD COLUMN sharer_role TEXT;
UPDATE lessons SET sharer_role = 'host' WHERE is_full = 1;
