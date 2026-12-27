-- 音檔教材的人物照：保留原始照片完整尺寸（photo_key），另外記錄手動指定的顯示裁切範圍（photo_crop，原圖像素 JSON {x,y,w,h}）。
ALTER TABLE lessons ADD COLUMN photo_key TEXT;
ALTER TABLE lessons ADD COLUMN photo_crop TEXT;
