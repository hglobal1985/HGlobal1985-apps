-- 邀請連結自動綁定介紹人（杜杜龍 2026-12-15）：會員分享出去的網址帶 ?r=<國碼+安麗會員編號>（例 r=TW9475831），
-- 對方（還沒登入）打開時，把「這台裝置是誰邀請的」記下來；第一個邀請的人算數，之後不會被蓋掉。
-- 只存裝置代號（隨機產生，放在對方瀏覽器的 cookie）、邀請人的會員代號（sub）與邀請碼，不存任何 Amway 資料。
CREATE TABLE IF NOT EXISTS invite_devices (
  device_id TEXT PRIMARY KEY,
  inviter_sub TEXT NOT NULL,
  code TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_invite_devices_inviter ON invite_devices(inviter_sub);
-- 對方註冊、會員資料存好「朋友介紹＝邀請人」之後記一筆（每位會員只記一次），同時通知邀請人。
CREATE TABLE IF NOT EXISTS invite_claims (
  member_sub TEXT PRIMARY KEY,
  inviter_sub TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_invite_claims_inviter ON invite_claims(inviter_sub);
