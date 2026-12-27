-- 寰宇總部中心頁的短網址（杜杜龍 2026-12-09：寰宇總部的 QR Code 是一長串網址，要和其他中心一樣有好看的短網址）：/hq
-- 「hq」是保留縮寫（舊的 /hq/流水號 課程網址仍認得），這裡只把 /hq 本身指向寰宇總部中心頁。
INSERT OR IGNORE INTO short_links (slug, kind, value, created_at) VALUES ('hq', 'center', '寰宇總部', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
