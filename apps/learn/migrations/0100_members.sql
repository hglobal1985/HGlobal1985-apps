-- 會員（members 區）：會員用過哪些裝置、邀請連結被點了幾次。會員本人的資料在會員中心，這裡不存第二份。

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
  identity TEXT NOT NULL DEFAULT '',             -- 點的人當時的身分：amway 事業經營者、newcomer 會員消費者、non 非安麗、guest 沒登入；空＝不知道
  at       TEXT NOT NULL
);
CREATE INDEX invite_clicks_by ON invite_clicks (by_id, at);
