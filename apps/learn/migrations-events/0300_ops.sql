-- 會員真的感受到的速度（負責：3 後台）：每天、哪一種（open 打開網站／play 影片開始動／page 換一頁）、落在哪一格、幾次。不存是誰。
CREATE TABLE speed_days (
  day TEXT NOT NULL,
  kind TEXT NOT NULL,
  b INTEGER NOT NULL,                   -- 第幾格（packages/shared/src/ops.ts 的 speedBox）
  n INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (kind, day, b)
) WITHOUT ROWID;
