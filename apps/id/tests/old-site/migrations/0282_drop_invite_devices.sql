-- 杜杜龍 2026-12-17 同意：邀請綁定以前記下的「對方裝置」舊資料一併永久刪除。
-- 之後伺服器永久不再記錄對方的裝置（見 docs/rules/member-central.md【永久・不可誤改】）。
DROP TABLE IF EXISTS invite_devices;
UPDATE invite_clicks SET device_id = '' WHERE device_id <> '';
