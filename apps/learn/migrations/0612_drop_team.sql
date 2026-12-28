-- 陪伴夥伴拿掉了（X-034），杜杜龍 2026-12-28 打 ok：舊紀錄一起刪。
-- 陪伴的同意、送花、這個功能發過的舊通知，刪了就沒有了。
DROP TABLE companions;
DROP TABLE flowers;
DELETE FROM notices WHERE type IN ('flower', 'team_ask', 'team_ok');
