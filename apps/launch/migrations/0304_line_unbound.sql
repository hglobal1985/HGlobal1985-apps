-- 會員自己或管理員解除過的 LINE 綁定（杜杜龍 2026-12-20）：LINE 登入的「自動綁定雲頻道」看到這裡有紀錄就不再自動綁回去；
-- 會員之後自己按綁定連結重新綁定時刪掉這筆。
CREATE TABLE IF NOT EXISTS line_unbound (
  member_sub TEXT NOT NULL,
  line_user_id TEXT NOT NULL,
  by_sub TEXT NOT NULL DEFAULT '',
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (member_sub, line_user_id)
) WITHOUT ROWID;
