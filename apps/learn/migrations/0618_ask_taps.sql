-- 第九批（杜杜龍 2027-01-01）：扭蛋連點送問 AI 的次數。一個人一列：這一輪連點從什麼時候開始、送到第幾次、今天一共送了幾次。
-- 次數由伺服器算：同一輪的同一次不能重複領，太快（不是手點的）、隔太久的不算，每天有上限（後台「問 AI › AI 出題」可以改）。
CREATE TABLE ask_taps (
  member_id TEXT PRIMARY KEY,
  run TEXT NOT NULL,
  step INTEGER NOT NULL DEFAULT 0,
  at_ms INTEGER NOT NULL,
  day TEXT NOT NULL DEFAULT '',
  got INTEGER NOT NULL DEFAULT 0
) WITHOUT ROWID;
