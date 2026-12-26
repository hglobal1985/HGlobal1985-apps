-- 短影音順不順：每上線一版、每種裝置各一列，看哪一次更新以後變慢（杜杜龍 2026-12-27 四道保護的第四道）。
-- 只有加總的次數，不記是誰、不記哪一支。
CREATE TABLE reel_smooth (
  sha TEXT NOT NULL,                    -- 哪一版（git 編號前 12 碼）
  plat TEXT NOT NULL,                   -- iphone、ipad、android、other
  first INTEGER NOT NULL,               -- 1＝剛打開的第一支
  since TEXT NOT NULL,                  -- 這一版第一次有紀錄的時間
  n INTEGER NOT NULL DEFAULT 0,         -- 動了幾次
  secs REAL NOT NULL DEFAULT 0,         -- 總共等了幾秒
  half INTEGER NOT NULL DEFAULT 0,      -- 半秒內就動的
  slow INTEGER NOT NULL DEFAULT 0,      -- 等超過 1.2 秒才動的
  fails INTEGER NOT NULL DEFAULT 0,     -- 等不到就滑走，或影片壞掉
  PRIMARY KEY (sha, plat, first)
) WITHOUT ROWID;
