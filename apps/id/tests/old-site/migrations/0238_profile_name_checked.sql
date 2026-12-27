-- 全站只用本名（杜杜龍 2026-12-12）：member_profiles.name 改存會員中心的本名（legal_name），排程定期向會員中心核對；這裡記最後核對時間。
ALTER TABLE member_profiles ADD COLUMN name_checked_at TEXT;
