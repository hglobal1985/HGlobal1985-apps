-- 縮圖秒數（杜杜龍 2026-12-05）：Mux 影片教材在「縮圖」分頁顯示的畫面取自影片第幾秒；NULL＝預設（起始秒數＋20 秒）。
ALTER TABLE lessons ADD COLUMN thumb_second INTEGER;
