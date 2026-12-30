-- 附件給誰下載（杜杜龍 2026-12-29：全站預設白金以上，每一門課可以自己改）。
ALTER TABLE courses ADD COLUMN download_who TEXT NOT NULL DEFAULT '';         -- 空白＝照全站預設；guest、member、partner、none、rank:獎銜代碼
ALTER TABLE courses ADD COLUMN download_enrolled INTEGER NOT NULL DEFAULT 0;  -- 1＝報名通過的人也可以下載
