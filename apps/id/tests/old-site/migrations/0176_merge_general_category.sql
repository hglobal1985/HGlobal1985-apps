-- 「一般」併入「未分類」（杜杜龍 2026-12-07）：只保留「未分類」。
-- 來源：最早的資料表（0001）把 courses.category 預設成「一般」，品牌資訊卡、雲端硬碟／YouTube 同步自動建立的教材卡沒填分類，就被自動標成「一般」（杜杜龍沒設定過）。
-- 1. 現有資料：分類只有「一般」的改成空白（＝未分類）；多個分類裡含「一般」的只拿掉「一般」。
UPDATE courses SET category = '' WHERE category = '一般';
UPDATE courses SET category = TRIM(REPLACE('、' || category || '、', '、一般、', '、'), '、') WHERE ('、' || category || '、') LIKE '%、一般、%';
UPDATE lessons SET categories = TRIM(REPLACE('、' || categories || '、', '、一般、', '、'), '、') WHERE ('、' || categories || '、') LIKE '%、一般、%';
-- 2. 以後：SQLite 不能改欄位預設值，用觸發器把新建立、沒填分類而被預設成「一般」的教材卡改回空白（未分類）。
CREATE TRIGGER IF NOT EXISTS courses_no_general_category AFTER INSERT ON courses WHEN NEW.category = '一般'
BEGIN
  UPDATE courses SET category = '' WHERE id = NEW.id;
END;
