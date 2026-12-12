-- 微信儲存櫃（杜杜龍 2026-12-12，規則見 docs/rules/line-locker.md「微信」）：和 LINE 共用同一個儲存櫃、收件匣、綁定表。
-- 微信帳號在 line_binds／line_inbox／locker_bind_requests 的帳號欄一律寫 wx:openid，訊息編號寫 wx:MsgId。
-- 第一階段只開放給名單上的會員（杜杜龍在「設定 › Line儲存櫃設定 › 微信收件名單」管理）。
CREATE TABLE locker_wechat_members (
  member_sub TEXT PRIMARY KEY,
  member_name TEXT NOT NULL DEFAULT '',
  added_by TEXT NOT NULL DEFAULT '',
  added_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
-- 微信傳來的照片、影片、語音要用 media_id 下載（照片另外有 PicUrl）；存成 JSON：{"m":"media_id","p":"PicUrl"}。
ALTER TABLE line_inbox ADD COLUMN media_ref TEXT NOT NULL DEFAULT '';
-- 微信的連線憑證（access_token，2 小時有效）與加好友 QR 碼網址：存起來重複用，不要每次都向微信要（每天有次數上限）。
CREATE TABLE wechat_state (
  k TEXT PRIMARY KEY,
  v TEXT NOT NULL,
  until TEXT NOT NULL
);
