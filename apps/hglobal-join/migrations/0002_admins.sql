-- 管理員名單（杜杜龍 2026-12-16：管理員一律在 App 內用邀請網址新增，不靠 Cloudflare 變數）
CREATE TABLE admins (
  member_sub TEXT PRIMARY KEY,   -- 中央會員編號
  name TEXT NOT NULL DEFAULT '', -- 加入當下的本名（顯示用）
  added_at INTEGER NOT NULL,
  added_by TEXT NOT NULL DEFAULT ''
);
-- 邀請網址 /admin-invite/<代碼>：24 小時有效、只能一人使用
CREATE TABLE admin_invites (
  code TEXT PRIMARY KEY,
  created_by TEXT NOT NULL,
  created_by_name TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  used_by TEXT,
  used_at INTEGER
);
