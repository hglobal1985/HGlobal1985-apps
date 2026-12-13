-- 教材的「完整版影片」標記（杜杜龍 2026-12-13）：勾了之後播放清單封面右下角出現實心小箱子徽章。
-- 和 is_full（課程最後那一列「完整版影片」，不算堂數、固定在最後）不同：full_mark 只是標記，教材照常排序、照常算。
ALTER TABLE lessons ADD COLUMN full_mark INTEGER NOT NULL DEFAULT 0;
-- 以前用「新增連結教材 › 完整版影片」建立的教材（名稱固定「完整版影片」）一律補上標記。
UPDATE lessons SET full_mark = 1 WHERE kind <> 'section' AND is_full = 0 AND title = '完整版影片';
