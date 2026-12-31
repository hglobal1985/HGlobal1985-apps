-- 底下的卡跟著系列的設定（杜杜龍 2026-12-30）：預設打勾；取消打勾的照自己原本填的。
ALTER TABLE courses ADD COLUMN inherit INTEGER NOT NULL DEFAULT 1;      -- 1＝繼承系列卡的設定
ALTER TABLE series ADD COLUMN rules_json TEXT NOT NULL DEFAULT '{}';     -- 往下帶的設定；沒寫的那一組＝每張卡自己設（packages/shared/src/inherit.ts）
-- 現有的系列：底下的卡本來就一樣的，直接當作系列的設定；不一樣的那一組先不固定，誰看得到什麼不會變。
UPDATE series SET rules_json = json_patch(rules_json, (SELECT CASE WHEN COUNT(DISTINCT scope) = 1 THEN json_object('scope', MIN(scope)) ELSE '{}' END FROM courses WHERE series_id = series.id AND trashed_at IS NULL)) WHERE name <> '未分類';
-- 獎銜一樣、只有「會長也可以」不一樣的：用比較嚴的那一種，不可以因為統一就放寬。
UPDATE series SET rules_json = json_patch(rules_json, (SELECT CASE WHEN COUNT(DISTINCT min_rank) = 1 THEN json_object('minRank', MIN(min_rank), 'presidentOk', json(CASE MIN(president_ok) WHEN 1 THEN 'true' ELSE 'false' END)) ELSE '{}' END FROM courses WHERE series_id = series.id AND trashed_at IS NULL)) WHERE name <> '未分類';
UPDATE series SET rules_json = json_patch(rules_json, (SELECT CASE WHEN COUNT(DISTINCT download_who || download_enrolled) = 1 THEN json_object('download', MIN(download_who), 'downloadEnrolled', json(CASE MIN(download_enrolled) WHEN 1 THEN 'true' ELSE 'false' END)) ELSE '{}' END FROM courses WHERE series_id = series.id AND trashed_at IS NULL)) WHERE name <> '未分類';
-- 還沒有卡的系列：和新系列一樣。
UPDATE series SET rules_json = '{"scope":"all","minRank":"none","presidentOk":true,"download":"","downloadEnrolled":false}' WHERE name <> '未分類' AND NOT EXISTS (SELECT 1 FROM courses WHERE series_id = series.id AND trashed_at IS NULL);
UPDATE versions SET n = n + 1 WHERE k = 'catalog';
