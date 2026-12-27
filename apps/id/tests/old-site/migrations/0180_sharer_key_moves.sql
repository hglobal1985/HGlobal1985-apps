-- 分享者改名的轉址紀錄（杜杜龍 2026-12-07：/speaker 臨時網址不論改幾次都要能轉址）。
-- 教材的分享者姓名從 A 改成 B 時記下 A→B；之後有人開 A 的臨時網址，而 A 已經沒有任何教材、也沒綁定會員，就沿著紀錄轉到最新的名字。
-- 只存名字鍵（去空白、小寫），不含任何會員編號。
CREATE TABLE sharer_key_moves (
  old_key TEXT PRIMARY KEY,
  new_key TEXT NOT NULL,
  moved_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
