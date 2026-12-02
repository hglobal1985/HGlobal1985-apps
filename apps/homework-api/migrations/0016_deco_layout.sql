-- 擺設位置與大小（杜杜龍 2026-12-02）：買過的裝飾可以在中央花園移動、放大，最後的配置記在這裡，該會員所有課程通用。
-- x、y＝在螢幕裡的位置比例（0～1，中心點）、sc＝放大倍率（0.5～3）；沒有值就用預設位置。
ALTER TABLE cosmetics ADD COLUMN x REAL;
ALTER TABLE cosmetics ADD COLUMN y REAL;
ALTER TABLE cosmetics ADD COLUMN sc REAL;
