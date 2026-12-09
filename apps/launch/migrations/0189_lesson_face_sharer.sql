-- 多位分享者時，手動指定哪一位的照片當教材的封面大頭照（杜杜龍 2026-12-09）：存姓名；空字串＝沒指定（多位時顯示播放三角形）。
ALTER TABLE lessons ADD COLUMN face_sharer TEXT NOT NULL DEFAULT '';
