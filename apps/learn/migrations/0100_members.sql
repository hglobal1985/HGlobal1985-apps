-- 會員（members 區）：跟上會員中心處理到哪裡、會員用過哪些裝置、邀請連結被點了幾次、夫妻和同一個人的建議。會員本人的資料在會員中心，這裡不存第二份。

CREATE TABLE follow (                            -- 會員中心的事處理到哪裡（只有一列）
  id           INTEGER PRIMARY KEY CHECK (id = 1),
  events       INTEGER NOT NULL DEFAULT 0,       -- 名冊的事件（合併、拆回、刪除…）做到第幾號
  notices      INTEGER NOT NULL DEFAULT 0,       -- 會員中心發的通知拿到第幾號
  units_json   TEXT NOT NULL DEFAULT '{}',       -- 已經跟著合併好的中心：{ 併掉的: 併進去的 }
  locked_until TEXT NOT NULL DEFAULT '',         -- 有人正在做：同一時間只能一個
  at           TEXT NOT NULL DEFAULT ''
);

-- 每位會員最多記 8 種裝置（同一支手機的 App 和瀏覽器算兩種）；只有超級管理員看得到，用來查「誰的手機有問題」
CREATE TABLE member_devices (
  member_id TEXT NOT NULL,
  device    TEXT NOT NULL,                       -- 型號|系統|瀏覽器|螢幕|app 或 web
  info_json TEXT NOT NULL DEFAULT '{}',          -- 型號、系統、瀏覽器、螢幕（給人看的字）
  first_at  TEXT NOT NULL,
  last_at   TEXT NOT NULL,
  PRIMARY KEY (member_id, device)
) WITHOUT ROWID;

-- 邀請連結每點一次一筆：不記點的人是誰、也不記他的裝置
CREATE TABLE invite_clicks (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  by_id    TEXT NOT NULL,                        -- 邀請人
  path     TEXT NOT NULL DEFAULT '',             -- 分享的是哪一頁
  title    TEXT NOT NULL DEFAULT '',             -- 那一頁當時的標題
  kind     TEXT NOT NULL DEFAULT '',             -- 點的人當時的身分：partner、consumer、outsider、guest 沒登入；空＝不知道
  at       TEXT NOT NULL
);
CREATE INDEX invite_clicks_by ON invite_clicks (by_id, at);

-- 「可能是夫妻」的建議按過「不是夫妻」（兩個名字）或「單身」（一個名字）的：以後不再問
CREATE TABLE couple_skips (
  key        TEXT PRIMARY KEY,                   -- 名字整理過、排好順序、用 | 隔開
  names_json TEXT NOT NULL,                      -- 畫面上顯示的名字
  at         TEXT NOT NULL,
  by_id      TEXT
) WITHOUT ROWID;
