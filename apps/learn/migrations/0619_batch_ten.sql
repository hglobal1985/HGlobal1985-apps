-- 第十批（杜杜龍 2027-01-01）。只新增，舊的程式照常能跑。

-- 人指定的那一格畫面：一選好就先抓，不用等發布；同一支影片的同一秒只抓一次，發布時直接拿來用。
-- state：wait＝正在抓、done＝抓好了、fail＝試了五次都抓不到（note 寫原因）。兩週後清掉，已經在用的圖不會被刪。
CREATE TABLE frames (
  media_id TEXT NOT NULL,
  sec REAL NOT NULL,
  state TEXT NOT NULL DEFAULT 'wait',
  file_key TEXT,
  tries INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  at TEXT NOT NULL,
  PRIMARY KEY (media_id, sec)
) WITHOUT ROWID;

-- 放在附件的影片：誰可以下載、誰可以打開原始影片（空白＝照這一堂課的設定）。
ALTER TABLE lessons ADD COLUMN save_who TEXT NOT NULL DEFAULT '';

-- 扭蛋連點排行榜：一個人一週一列，星期一（台灣時間）重新開始。n＝這一週點了幾下（伺服器算的）。
CREATE TABLE ask_tap_weeks (
  week TEXT NOT NULL,
  member_id TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  best INTEGER NOT NULL DEFAULT 0,
  at TEXT NOT NULL,
  PRIMARY KEY (week, member_id)
) WITHOUT ROWID;
CREATE INDEX ask_tap_weeks_top ON ask_tap_weeks (week, n DESC, at);
-- 不想上榜的人：自己在排行榜按的。
CREATE TABLE ask_tap_off (
  member_id TEXT PRIMARY KEY,
  at TEXT NOT NULL
) WITHOUT ROWID;
