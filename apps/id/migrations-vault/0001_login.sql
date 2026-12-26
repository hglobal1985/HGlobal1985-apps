-- 保險箱（hg-vault）：登入方式、登入鑰匙、電話、生日、信箱。只有會員中心打得開，名冊窗口碰不到。
-- 所有鑰匙只存雜湊，看得到這個資料庫也沒辦法拿去登入。

-- 登入方式：LINE／Google／Apple 認到的是哪一位會員。
CREATE TABLE identities (
  provider      TEXT NOT NULL CHECK (provider IN ('google', 'line', 'apple')),
  subject       TEXT NOT NULL,                         -- 對方給的固定編號
  member_id     TEXT NOT NULL,
  email         TEXT,
  email_ok      INTEGER NOT NULL DEFAULT 0 CHECK (email_ok IN (0, 1)),      -- 對方驗證過這個信箱
  email_relay   INTEGER NOT NULL DEFAULT 0 CHECK (email_relay IN (0, 1)),   -- Apple 的代轉信箱（不能拿來認人）
  picture       TEXT,                                  -- 對方那邊現在的大頭照網址（會過期，用的時候要存一份回來）
  linked_at     TEXT NOT NULL,
  last_at       TEXT,
  PRIMARY KEY (provider, subject)
) WITHOUT ROWID;
CREATE INDEX identities_member ON identities (member_id);
CREATE INDEX identities_email ON identities (lower(email)) WHERE email IS NOT NULL;

-- 「請人幫我接回來」：換了登入方式、又沒辦法自己用以前的方式確認的人，由杜杜龍看過再接到原本的帳號。
CREATE TABLE claims (
  id         TEXT PRIMARY KEY,
  provider   TEXT NOT NULL CHECK (provider IN ('google', 'line', 'apple')),
  subject    TEXT NOT NULL,
  email      TEXT,
  name       TEXT NOT NULL,                            -- 他打的名字
  note       TEXT,                                     -- 他說的中心、上手，或以前怎麼登入的
  state      TEXT NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting', 'done', 'no')),
  member_id  TEXT,                                     -- 接到哪個帳號
  at         TEXT NOT NULL,
  decided_at TEXT,
  by_id      TEXT
);
CREATE UNIQUE INDEX claims_one ON claims (provider, subject) WHERE state = 'waiting'; -- 同一個登入帳號只會有一件在等
CREATE INDEX claims_state ON claims (state, at);
CREATE INDEX claims_member ON claims (member_id) WHERE member_id IS NOT NULL;

-- 登入的正本。四種登入放同一張，登出、停用、強制登出、刪除帳號才能一句話全部收掉，不會漏一種。
-- 沒有到期這回事：只有 ended_at 有值才算失效。
CREATE TABLE logins (
  id         TEXT PRIMARY KEY,                         -- 登入編號（App 那邊叫 sid）
  member_id  TEXT NOT NULL,
  kind       TEXT NOT NULL CHECK (kind IN ('new', 'app', 'shared', 'web')), -- 新的登入／舊接法的長期憑證（繳作業、點餐、舊版行動大學）／同一台裝置共用的登入／會員中心自己網頁的登入
  app        TEXT,                                     -- 哪一款 App；shared、web 是 null
  hash       TEXT NOT NULL,                            -- 登入串的雜湊
  hash2      TEXT,                                     -- app：換號以前的上一把；shared：放在瀏覽器的那一把
  shared     TEXT,                                     -- app：屬於哪一筆共用登入（登出那一筆，這些一起登出）
  scope      TEXT,                                     -- app：權限範圍
  device     TEXT,                                     -- 哪一台裝置（給本人看的名字）
  platform   TEXT,                                     -- web、ios、android
  how        TEXT,                                     -- 怎麼進來的：line、google、apple、upgrade（舊憑證換的）、shared（別款 App 登入過）、transfer（主畫面通行證）
  auth_at    TEXT NOT NULL,                            -- 上一次真的用 LINE／Google／Apple 確認是本人的時間
  stepup_at  TEXT,                                     -- web：上一次按指紋或臉部的時間（後台改鑰匙要看）
  created_at TEXT NOT NULL,
  seen_at    TEXT NOT NULL,                            -- 最後使用時間（一天最多更新一次）
  ended_at   TEXT,
  ended_why  TEXT                                      -- logout、all、off、forced、deleted、switch
);
CREATE INDEX logins_hash ON logins (hash);
CREATE INDEX logins_member ON logins (member_id, ended_at);
CREATE INDEX logins_shared ON logins (shared) WHERE shared IS NOT NULL;
CREATE INDEX logins_ended ON logins (ended_at) WHERE ended_at IS NOT NULL;
CREATE INDEX logins_live ON logins (kind) WHERE ended_at IS NULL;

-- 只能用一次的代碼，全部放同一張：走到一半的登入、通行碼、共用登入的交換碼、搬到主畫面的快速登入、按指紋的題目…
CREATE TABLE codes (
  hash       TEXT PRIMARY KEY,                         -- 代碼的雜湊（題目類的直接是題目）
  kind       TEXT NOT NULL,
  member_id  TEXT,
  app        TEXT,
  data_json  TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at    TEXT
) WITHOUT ROWID;
CREATE INDEX codes_expires ON codes (expires_at);
CREATE INDEX codes_member ON codes (member_id) WHERE member_id IS NOT NULL;

-- 停用帳號的紀錄（現在有沒有停用，看名冊的 persons.state）。
CREATE TABLE suspensions (
  id         TEXT PRIMARY KEY,
  member_id  TEXT NOT NULL,
  why        TEXT,
  at         TEXT NOT NULL,
  by_id      TEXT,
  ended_at   TEXT,
  ended_by   TEXT
);
CREATE INDEX suspensions_member ON suspensions (member_id, at);

-- 後台改鑰匙、改網址這幾件事，要超級管理員本人按指紋或臉部。會員登入用不到這張表。
CREATE TABLE admin_keys (
  id         TEXT PRIMARY KEY,
  member_id  TEXT NOT NULL,
  credential TEXT NOT NULL UNIQUE,
  public_key TEXT NOT NULL,
  alg        INTEGER NOT NULL,
  counter    INTEGER NOT NULL DEFAULT 0,
  name       TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_at    TEXT
);
CREATE INDEX admin_keys_member ON admin_keys (member_id);

-- 別的 App 的伺服器自己來查時用的鑰匙（舊接法的服務鑰匙、別的雲端帳號的對外窗口）。
CREATE TABLE service_keys (
  id         TEXT PRIMARY KEY,
  app        TEXT NOT NULL,
  kind       TEXT NOT NULL CHECK (kind IN ('service', 'outside')),
  hash       TEXT NOT NULL,
  created_at TEXT NOT NULL,
  by_id      TEXT,
  last_at    TEXT,
  ended_at   TEXT
);
CREATE INDEX service_keys_app ON service_keys (app, kind, ended_at);
CREATE INDEX service_keys_hash ON service_keys (hash);
-- 對外窗口一天查了幾位（有上限，被亂抓時擋得住）。
CREATE TABLE service_uses (
  app  TEXT NOT NULL,
  day  TEXT NOT NULL,
  n    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (app, day)
) WITHOUT ROWID;

-- 用寰宇帳號登入別的網站（OpenID Connect，繁星回聲在用）。
CREATE TABLE oauth_clients (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  secret_hash  TEXT,
  auth_method  TEXT NOT NULL DEFAULT 'client_secret_basic',
  returns_json TEXT NOT NULL,                          -- 登記過的轉回網址
  leaves_json  TEXT NOT NULL DEFAULT '[]',             -- 登出後可以回去的網址
  scopes_json  TEXT NOT NULL,
  state        TEXT NOT NULL DEFAULT 'on' CHECK (state IN ('on', 'off')),
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);
CREATE TABLE oauth_codes (
  hash       TEXT PRIMARY KEY,
  client     TEXT NOT NULL,
  member_id  TEXT NOT NULL,
  login      TEXT NOT NULL,                            -- 哪一筆會員中心登入
  return_url TEXT NOT NULL,
  scope      TEXT NOT NULL,
  challenge  TEXT NOT NULL,
  nonce      TEXT,
  auth_at    TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at    TEXT
) WITHOUT ROWID;
CREATE INDEX oauth_codes_expires ON oauth_codes (expires_at);
CREATE INDEX oauth_codes_member ON oauth_codes (member_id);
CREATE TABLE oauth_tokens (
  hash       TEXT PRIMARY KEY,
  family     TEXT NOT NULL,                            -- 同一次登入換出來的都是同一家
  client     TEXT NOT NULL,
  member_id  TEXT NOT NULL,
  login      TEXT NOT NULL,
  scope      TEXT NOT NULL,
  auth_at    TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  rotated_at TEXT,                                     -- 已經換成新的一把
  ended_at   TEXT
) WITHOUT ROWID;
CREATE INDEX oauth_tokens_family ON oauth_tokens (family);
CREATE INDEX oauth_tokens_member ON oauth_tokens (member_id);
CREATE INDEX oauth_tokens_expires ON oauth_tokens (expires_at);
