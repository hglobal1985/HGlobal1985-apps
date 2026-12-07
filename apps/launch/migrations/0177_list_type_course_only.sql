-- 課程清單類型只在教材卡設定（杜杜龍 2026-12-07：移除系列卡的「課程清單類型」）。
-- 原本系列設成短片類／主題類的，先把類型搬到該系列底下每張教材卡（結果不變），再把系列的設定清回混合類（欄位保留但不再使用）。
UPDATE courses
SET list_type = (SELECT s.list_type FROM series_settings s WHERE s.series = courses.series),
    is_shorts = CASE WHEN (SELECT s.list_type FROM series_settings s WHERE s.series = courses.series) = 'shorts' THEN 1 ELSE 0 END
WHERE series <> '' AND EXISTS (SELECT 1 FROM series_settings s WHERE s.series = courses.series AND s.list_type IN ('shorts', 'theme'));
UPDATE series_settings SET list_type = 'mixed' WHERE list_type <> 'mixed';
