-- 加入／邀請網址改成「課程編號／組別編號」（杜杜龍 2026-12-02）：/join/1＝課程 1、/join/1/2＝課程 1 的第 2 組；
-- 組長邀請 /invite/1/2、老師邀請 /invite/1、管理員邀請 /invite/1/manager。舊的隨機代碼一律作廢（內部測試階段，不轉址）。
-- join_code 欄位保留（資料表有 UNIQUE 限制不好拔掉），內容改成這個公開路徑：課程＝"1"、小組＝"1/2"。
ALTER TABLE groups ADD COLUMN short_no INTEGER;
UPDATE groups SET short_no = (SELECT COUNT(*) FROM groups g2 WHERE g2.activity_id = groups.activity_id AND (g2.position < groups.position OR (g2.position = groups.position AND g2.id <= groups.id)));
CREATE UNIQUE INDEX IF NOT EXISTS idx_groups_short_no ON groups (activity_id, short_no);
UPDATE activities SET join_code = CAST(short_no AS TEXT);
UPDATE groups SET join_code = (SELECT CAST(a.short_no AS TEXT) FROM activities a WHERE a.id = groups.activity_id) || '/' || CAST(short_no AS TEXT);
DELETE FROM invites;
