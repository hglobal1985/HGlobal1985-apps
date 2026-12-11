-- 新增連結類型「安麗行動大學」（杜杜龍 2026-12-11）：tw.click.amway.com 的連結一律用學士帽圖示。
-- 舊資料原本存成 web（網頁），這裡依同一套規則（link-rules.ts）補上新類型；只改目前是 web 的。
UPDATE lesson_attachments SET att_type = 'amway_learn' WHERE att_type = 'web' AND lower(link_url) LIKE 'http%://tw.click.amway.com/%';
UPDATE lesson_extras SET att_type = 'amway_learn' WHERE att_type = 'web' AND lower(link_url) LIKE 'http%://tw.click.amway.com/%';
UPDATE library_items SET att_type = 'amway_learn' WHERE att_type = 'web' AND lower(url) LIKE 'http%://tw.click.amway.com/%';
