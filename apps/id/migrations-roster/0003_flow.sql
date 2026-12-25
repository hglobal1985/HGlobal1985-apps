-- App 登記、通知、每一次改變、給 App 讀的事件。

-- App 登記：每一款的名字、網址、可以拿哪些資料、開著還是停用，只寫在這裡。
CREATE TABLE apps (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  state         TEXT NOT NULL DEFAULT 'on' CHECK (state IN ('on', 'paused', 'off')), -- 開著／暫停登入／整款停用（名冊窗口和會員中心都不再回答它）
  why           TEXT,                                  -- 為什麼暫停
  kind          TEXT NOT NULL DEFAULT 'inside' CHECK (kind IN ('inside', 'outside', 'login')), -- 同一個雲端帳號／別的帳號（用鑰匙）／只用寰宇帳號登入（OpenID Connect）
  url           TEXT,                                  -- 打開這款 App 的網址（「我的 App」用）
  icon          TEXT,
  pos           INTEGER NOT NULL DEFAULT 0,
  callback      TEXT,                                  -- 登入完轉回哪裡（新的登入方式）
  origins_json  TEXT NOT NULL DEFAULT '[]',            -- 網頁版的網址來源
  returns_json  TEXT NOT NULL DEFAULT '[]',            -- 手機 App 的回傳網址
  fields_json   TEXT NOT NULL DEFAULT '[]',            -- 可以查會員的哪些欄位
  scopes_json   TEXT,                                  -- 舊接法：權限範圍；null＝全部
  purposes_json TEXT NOT NULL DEFAULT '[]',            -- 可以為了什麼事查聯絡信箱
  google_json   TEXT NOT NULL DEFAULT '[]',            -- 額外的 Google 用戶端編號
  config_json   TEXT NOT NULL DEFAULT '{}',            -- 給 App 讀的公開設定
  min_version   TEXT NOT NULL DEFAULT '0.0.0',
  ios           TEXT,
  android       TEXT,
  hook_url      TEXT,                                  -- 有事要通知它的網址（舊接法）
  hook_on       INTEGER NOT NULL DEFAULT 0 CHECK (hook_on IN (0, 1)),
  hook_ver      INTEGER NOT NULL DEFAULT 1,            -- 簽章鑰匙第幾版
  people_url    TEXT,                                  -- 去哪裡問「還有哪些還沒註冊的人」
  day_limit     INTEGER NOT NULL DEFAULT 20000,        -- 對外窗口：一天最多查幾位
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  by_id         TEXT
);
-- 誰用過哪一款 App（「我的 App」、要通知哪幾款）。
CREATE TABLE app_members (
  member_id TEXT NOT NULL,
  app       TEXT NOT NULL,
  first_at  TEXT NOT NULL,
  last_at   TEXT NOT NULL,
  PRIMARY KEY (member_id, app)
) WITHOUT ROWID;
CREATE INDEX app_members_app ON app_members (app, last_at);
-- 共用功能（例如上傳設定）：設定放一份，每款 App 自己決定要不要參加。
CREATE TABLE features (
  key           TEXT PRIMARY KEY,
  settings_json TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  by_id         TEXT
);
CREATE TABLE feature_apps (
  key        TEXT NOT NULL,
  app        TEXT NOT NULL,
  joined     INTEGER NOT NULL DEFAULT 1 CHECK (joined IN (0, 1)),
  status     TEXT,
  note       TEXT,
  checked_at TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (key, app)
) WITHOUT ROWID;

-- 會員中心發的通知。行動大學每分鐘來拿，和它自己的通知放在同一頁；號碼只會變大，不會漏也不會重複。
CREATE TABLE notices (
  seq          INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id    TEXT NOT NULL,
  type         TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  same         TEXT,                                   -- 同一件事的代號：已經通知過就不再發
  batch        TEXT,                                   -- 跟著哪一次改變發的：那一批被復原，還沒送出去的通知一起收回
  at           TEXT NOT NULL,
  read_at      TEXT
);
CREATE INDEX notices_member ON notices (member_id, seq);
CREATE UNIQUE INDEX notices_same ON notices (member_id, same) WHERE same IS NOT NULL;
CREATE INDEX notices_batch ON notices (batch) WHERE batch IS NOT NULL;
CREATE INDEX notices_thing ON notices (same) WHERE same IS NOT NULL;

-- 每一次改變：舊值、新值、批號。同一個動作同一個批號，可以整批退回去。不含電話、生日、信箱（那些在保險箱）。
CREATE TABLE changes (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  batch     TEXT NOT NULL,
  what      TEXT NOT NULL,                             -- 做了什麼（代碼，例 review.approve）
  member_id TEXT,                                      -- 改到誰
  tbl       TEXT NOT NULL,                             -- 哪一張表；空字串＝只記動作
  row_json  TEXT NOT NULL DEFAULT '{}',                -- 哪一筆（主鍵）
  old_json  TEXT,                                      -- 改之前；null＝原本沒有這一筆
  new_json  TEXT,                                      -- 改之後；null＝刪掉了
  by_id     TEXT,                                      -- 誰做的；null＝系統
  app       TEXT,
  at        TEXT NOT NULL,
  undone_at TEXT,
  undone_by TEXT
);
CREATE INDEX changes_batch ON changes (batch);
CREATE INDEX changes_member ON changes (member_id, id);
CREATE INDEX changes_by ON changes (by_id, id);
CREATE INDEX changes_what ON changes (what, id);

-- 給 App 讀的事件：每款 App 記得自己讀到第幾號，漏收、斷線都能自己補上。
CREATE TABLE events (
  seq       INTEGER PRIMARY KEY AUTOINCREMENT,
  kind      TEXT NOT NULL CHECK (kind IN ('signout', 'off', 'on', 'merged', 'split', 'deleted', 'card', 'role', 'unit', 'notice')),
  member_id TEXT,
  other     TEXT,                                      -- merged：併到哪個帳號；split：從哪個帳號拆回來；signout：哪一筆登入；card：改了哪些欄位
  at        TEXT NOT NULL
);
CREATE INDEX events_at ON events (at);
-- 被單獨登出的登入編號（90 天後清掉）。
CREATE TABLE signed_out (
  sid       TEXT PRIMARY KEY,
  member_id TEXT NOT NULL,
  at        TEXT NOT NULL
) WITHOUT ROWID;
CREATE INDEX signed_out_member ON signed_out (member_id, at);

-- 舊接法的通知（繳作業在用）：送不到會照時間表重送。
CREATE TABLE hooks (
  id          TEXT PRIMARY KEY,
  app         TEXT NOT NULL,
  member_id   TEXT NOT NULL,
  type        TEXT NOT NULL,
  fields_json TEXT,
  detail_json TEXT,
  state       TEXT NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting', 'sent', 'failed')),
  tries       INTEGER NOT NULL DEFAULT 0,
  next_at     TEXT NOT NULL,
  last_at     TEXT,
  last_status INTEGER,
  last_error  TEXT,
  created_at  TEXT NOT NULL
);
CREATE INDEX hooks_due ON hooks (state, next_at);
CREATE INDEX hooks_app ON hooks (app, created_at);
CREATE INDEX hooks_open ON hooks (member_id, app, type) WHERE state = 'waiting' AND tries = 0;

-- 後台設定（例如「會員消費者要先審核」）。
CREATE TABLE settings (
  key        TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  by_id      TEXT
);
-- 兩個資料庫要一起改時：保險箱先寫好「待辦」，名冊這邊做完就在這裡留記號，重做也不會做兩次。
CREATE TABLE applied (
  id TEXT PRIMARY KEY,
  at TEXT NOT NULL
) WITHOUT ROWID;
