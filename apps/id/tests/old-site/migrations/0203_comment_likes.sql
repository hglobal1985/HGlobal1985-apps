-- 留言按讚（杜杜龍 2026-12-10）：會員、訪客（guest:編號）都可以按讚，每人每則一次；再按一次＝收回。
CREATE TABLE comment_likes (
  comment_id TEXT NOT NULL,
  liker_sub TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (comment_id, liker_sub)
);
CREATE INDEX comment_likes_sub ON comment_likes(liker_sub);
