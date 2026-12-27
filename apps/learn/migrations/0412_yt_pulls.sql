-- 先把 YouTube 的聲音拿好：只記「正在拿、試過沒拿到」的影片。拿到了就從這裡拿掉（存在 yt_audio），從來沒試過的也不在這裡。
CREATE TABLE yt_pulls (
  video TEXT PRIMARY KEY,                -- YouTube 影片編號
  state TEXT NOT NULL DEFAULT 'wait',    -- wait 還會自己再試、bad 試滿了，等人按「再試」
  tries INTEGER NOT NULL DEFAULT 0,      -- 試了幾次沒拿到
  first INTEGER NOT NULL DEFAULT 0,      -- 1＝有人按了「再試」：排最前面
  wake_at TEXT NOT NULL DEFAULT '',      -- 這個時間以前不要再試
  held_until TEXT NOT NULL DEFAULT '',   -- 有人正在拿：這個時間以前別人不可以拿同一支
  stage TEXT NOT NULL DEFAULT '',        -- 正在拿的那一步
  note TEXT NOT NULL DEFAULT '',         -- 上一次為什麼沒拿到
  at TEXT NOT NULL
) WITHOUT ROWID;
