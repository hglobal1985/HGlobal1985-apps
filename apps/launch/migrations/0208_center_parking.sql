-- 中心停車資訊（杜杜龍 2026-12-11）：顯示在中心課表卡的地址下方，格式和地址一樣（有圖示的淡綠條）。
ALTER TABLE center_info ADD COLUMN parking TEXT NOT NULL DEFAULT '';
