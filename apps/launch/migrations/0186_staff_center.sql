-- 課表上傳提醒（杜杜龍 2026-12-08）：記下每位會員是哪個中心的管理員（會長或音控），登入時更新；提醒信只寄給還沒上傳課表的中心的管理員。
ALTER TABLE member_contacts ADD COLUMN staff_center_key TEXT;
CREATE INDEX IF NOT EXISTS idx_member_contacts_staff ON member_contacts(staff_center_key);
