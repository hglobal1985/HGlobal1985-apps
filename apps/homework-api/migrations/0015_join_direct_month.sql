-- 透過連結加入一律直接加入、不用核准（杜杜龍 2026-12-02）：拿掉「加入要核准」設定；週期單位「月」改叫「個月」。
ALTER TABLE activities DROP COLUMN join_approval;
UPDATE activities SET period_unit = '個月' WHERE period_unit = '月';
UPDATE lessons SET title = substr(title, 1, length(title) - 1) || '個月' WHERE title GLOB '第*月' AND title NOT GLOB '*個月';
UPDATE members SET status = 'active' WHERE status = 'pending';
