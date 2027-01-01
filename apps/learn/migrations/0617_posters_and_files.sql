-- 第九批（杜杜龍 2027-01-01）：課程、系列可以放很多張海報一起輪播；影片可以只放在「附件」。只新增欄位，舊版程式照樣能跑。
-- posters_json：直式封面（edm_key）以外的海報，照順序放圖片鑰匙。
ALTER TABLE courses ADD COLUMN posters_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE series ADD COLUMN posters_json TEXT NOT NULL DEFAULT '[]';
-- as_file：這支影片只放在「附件」，不列在課程的列表、縮圖，也不算堂數。
ALTER TABLE lessons ADD COLUMN as_file INTEGER NOT NULL DEFAULT 0;
