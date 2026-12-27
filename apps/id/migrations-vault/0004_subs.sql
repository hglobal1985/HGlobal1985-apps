-- 「用寰宇帳號登入」的網站認得的固定編號：第一次給的是哪個，以後就一直是那個，會員中心合併帳號也不變（杜杜龍 2026-12-27）。
CREATE TABLE oauth_subs (
  id        TEXT PRIMARY KEY,                -- 網站代號.編號：同一個網站裡，一個編號只會是一個人的
  client    TEXT NOT NULL,
  sub       TEXT NOT NULL,                   -- 給那個網站的編號
  member_id TEXT NOT NULL,                   -- 現在是會員中心的哪一位；合併時改成留下來的那位，拆回時還原
  at        TEXT NOT NULL                    -- 第一次給的時間；有兩個時，一律用最早的
) WITHOUT ROWID;
CREATE INDEX oauth_subs_member ON oauth_subs (member_id, client);
-- 已經用過的人：原本拿到的就是會員編號。
INSERT INTO oauth_subs (id, client, sub, member_id, at) SELECT client || '.' || member_id, client, member_id, member_id, MIN(created_at) FROM oauth_tokens GROUP BY client, member_id;
-- 繁星回聲可以多拿登入信箱（杜杜龍 2026-12-27：「可以給信箱」）。其他網站照舊不給，要多給先問他。
UPDATE oauth_clients SET scopes_json = '["openid","profile","email"]' WHERE id = 'echo';
