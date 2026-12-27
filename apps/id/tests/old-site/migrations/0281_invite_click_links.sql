-- 邀請成果逐連結統計（杜杜龍 2026-12-17）：每一次點擊多記「打開的是哪個網址、標題、點的人是哪種身份」。
-- identity：amway＝安麗事業經營者、newcomer＝安麗會員消費者、non＝非安麗會員、guest＝還沒登入的訪客；舊紀錄是空白。
ALTER TABLE invite_clicks ADD COLUMN path TEXT NOT NULL DEFAULT '';
ALTER TABLE invite_clicks ADD COLUMN title TEXT NOT NULL DEFAULT '';
ALTER TABLE invite_clicks ADD COLUMN identity TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS idx_invite_clicks_path ON invite_clicks (inviter_sub, path);
