-- 獎銜代碼換成官方英文名稱（中央串接指令 2026-12-09.11、檢查清單第 62 項，杜杜龍 2026-12-08）。
-- 本站存過獎銜代碼的地方：獎銜表 ranks（課程最低獎銜引用它）、courses.min_rank_code、sessions.rank_code、
-- lessons.sharer_rank、lessons.extra_sharers（JSON 裡的 "rank"）、album_permissions.upload_min_rank、
-- 審核紀錄 review_log（field_key='rank' 的 from_text／to_text／final_text，畫面用獎銜表把代碼換成名稱）。
-- ranks.code 被外鍵引用：先以暫時名稱、負數順序插入新代碼列 → 把引用改到新代碼 → 刪掉舊代碼列 → 還原名稱與順序。
CREATE TABLE _rank_map (old TEXT PRIMARY KEY, new TEXT NOT NULL);
INSERT INTO _rank_map (old, new) VALUES
  ('r03', 'Percent_3'),
  ('r06', 'Percent_6'),
  ('r09', 'Percent_9'),
  ('r12', 'Percent_12'),
  ('r12a', 'Percent_12_Basic'),
  ('r15', 'Percent_15'),
  ('r15b', 'Bronze'),
  ('r18', 'Percent_18'),
  ('r21', 'Percent_21'),
  ('silver', 'Silver_Producer'),
  ('gold', 'Gold_Producer'),
  ('platinum', 'Platinum'),
  ('ruby', 'Ruby'),
  ('f_platinum', 'Founders_Platinum'),
  ('f_ruby', 'Founders_Ruby'),
  ('pearl', 'Pearl'),
  ('sapphire', 'Sapphire'),
  ('f_sapphire', 'Founders_Sapphire'),
  ('emerald', 'Emerald'),
  ('f_emerald', 'Founders_Emerald'),
  ('diamond', 'Diamond'),
  ('f_diamond', 'Founders_Diamond'),
  ('exec_diamond', 'Executive_Diamond'),
  ('g_exec_diamond', 'GAR_Executive_Diamond'),
  ('f_exec_diamond', 'Founders_Executive_Diamond'),
  ('g_f_exec_diamond', 'GAR_Founders_Executive_Diamond'),
  ('double_diamond', 'Double_Diamond'),
  ('g_double_diamond', 'GAR_Double_Diamond'),
  ('f_double_diamond', 'Founders_Double_Diamond'),
  ('g_f_double_diamond', 'GAR_Founders_Double_Diamond'),
  ('triple_diamond', 'Triple_Diamond'),
  ('g_triple_diamond', 'GAR_Triple_Diamond'),
  ('f_triple_diamond', 'Founders_Triple_Diamond'),
  ('g_f_triple_diamond', 'GAR_Founders_Triple_Diamond'),
  ('crown', 'Crown'),
  ('g_crown', 'GAR_Crown'),
  ('f_crown', 'Founders_Crown'),
  ('g_f_crown', 'GAR_Founders_Crown'),
  ('crown_ambassador', 'Crown_Ambassador'),
  ('g_crown_ambassador', 'GAR_Crown_Ambassador'),
  ('f_crown_ambassador', 'Founders_Crown_Ambassador'),
  ('g_f_crown_ambassador', 'GAR_Founders_Crown_Ambassador');
DELETE FROM ranks WHERE code IN (SELECT new FROM _rank_map); -- 防呆：新代碼列理論上不存在（會撞名稱唯一限制而插不進來）
INSERT INTO ranks (code, name, sort_order) SELECT m.new, char(1) || r.name, -r.sort_order FROM ranks r JOIN _rank_map m ON m.old = r.code;
UPDATE courses SET min_rank_code = (SELECT new FROM _rank_map WHERE old = courses.min_rank_code) WHERE min_rank_code IN (SELECT old FROM _rank_map);
UPDATE sessions SET rank_code = (SELECT new FROM _rank_map WHERE old = sessions.rank_code) WHERE rank_code IN (SELECT old FROM _rank_map);
UPDATE lessons SET sharer_rank = (SELECT new FROM _rank_map WHERE old = lessons.sharer_rank) WHERE sharer_rank IN (SELECT old FROM _rank_map);
UPDATE album_permissions SET upload_min_rank = (SELECT new FROM _rank_map WHERE old = album_permissions.upload_min_rank) WHERE upload_min_rank IN (SELECT old FROM _rank_map);
-- 其他分享者（JSON 陣列，每位 {"name","rank","title"}）：逐一把 "rank":"舊" 換成 "rank":"新"。
UPDATE lessons SET extra_sharers = (
  SELECT json_group_array(json_set(e.value, '$.rank', COALESCE((SELECT new FROM _rank_map WHERE old = json_extract(e.value, '$.rank')), json_extract(e.value, '$.rank'))))
  FROM json_each(lessons.extra_sharers) e
) WHERE extra_sharers <> '[]' AND json_valid(extra_sharers) AND EXISTS (SELECT 1 FROM json_each(lessons.extra_sharers) e WHERE json_extract(e.value, '$.rank') IN (SELECT old FROM _rank_map));
UPDATE review_log SET from_text = (SELECT new FROM _rank_map WHERE old = review_log.from_text) WHERE field_key = 'rank' AND from_text IN (SELECT old FROM _rank_map);
UPDATE review_log SET to_text = (SELECT new FROM _rank_map WHERE old = review_log.to_text) WHERE field_key = 'rank' AND to_text IN (SELECT old FROM _rank_map);
UPDATE review_log SET final_text = (SELECT new FROM _rank_map WHERE old = review_log.final_text) WHERE field_key = 'rank' AND final_text IN (SELECT old FROM _rank_map);
DELETE FROM ranks WHERE code IN (SELECT old FROM _rank_map);
UPDATE ranks SET name = substr(name, 2), sort_order = -sort_order WHERE sort_order < 0;
DROP TABLE _rank_map;
