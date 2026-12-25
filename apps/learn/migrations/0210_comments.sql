-- 留言：訪客的稱呼、刪掉以後留一天、檢舉、封鎖（負責：2 看）

ALTER TABLE comments ADD COLUMN guest_name TEXT NOT NULL DEFAULT '';
ALTER TABLE comments ADD COLUMN gone_at TEXT;          -- 刪掉的時間（status＝gone）；留一天給「復原」用
CREATE INDEX comments_net ON comments(net_hash, created_at) WHERE net_hash <> '';
CREATE INDEX comments_gone ON comments(gone_at) WHERE gone_at IS NOT NULL;

CREATE TABLE comment_reports (         -- 檢舉
  comment_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  why TEXT NOT NULL DEFAULT '',
  at TEXT NOT NULL,
  done_at TEXT,                         -- 處理完的時間
  PRIMARY KEY (comment_id, member_id)
) WITHOUT ROWID;
CREATE INDEX comment_reports_open ON comment_reports(at) WHERE done_at IS NULL;

CREATE TABLE comment_blocks (          -- 封鎖：這個人不再看到他的留言
  member_id TEXT NOT NULL,
  blocked_id TEXT NOT NULL,             -- 會員編號，或 guest:訪客代號
  at TEXT NOT NULL,
  PRIMARY KEY (member_id, blocked_id)
) WITHOUT ROWID;
