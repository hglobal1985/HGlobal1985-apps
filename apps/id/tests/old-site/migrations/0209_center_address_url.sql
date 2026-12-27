-- 中心地址的地圖網址（杜杜龍 2026-12-11）：有的話「導航」直接開這個網址；沒有就用地址文字搜尋。
ALTER TABLE center_info ADD COLUMN address_url TEXT NOT NULL DEFAULT '';
