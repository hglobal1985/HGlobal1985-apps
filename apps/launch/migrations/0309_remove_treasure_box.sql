-- 永久移除「成交百寶箱」（杜杜龍 2026-12-21「已經不再用了，要清除乾淨」）。
-- 這門課只剩 13 個空區塊（沒有教材、沒有照片、沒有報名）；品牌卡最前面的 13 個連結區塊一起刪。
DELETE FROM lessons WHERE id LIKE '%-treasure' AND link_block_id IN (SELECT id FROM lessons WHERE course_id = 'cqqxw4z2');
DELETE FROM lessons WHERE course_id = 'cqqxw4z2';
DELETE FROM center_subscriptions WHERE center_key = 'course:cqqxw4z2';
DELETE FROM page_views WHERE kind = 'course' AND key = 'cqqxw4z2';
DELETE FROM courses WHERE id = 'cqqxw4z2';
DELETE FROM album_permissions WHERE key = 'group:treasure';
