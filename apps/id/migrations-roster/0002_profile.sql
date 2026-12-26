-- 少用的資料欄位、欄位的排法、審核、邀請卡、協助窗口。

-- 欄位：內建的由程式帶著，這裡只記改過的（順序、名稱、收起來）；custom=1 是後台自己加的欄位。
CREATE TABLE fields (
  key         TEXT PRIMARY KEY,
  grp         TEXT NOT NULL,                           -- 哪一區：blocks（大區塊）、basic、education、contact、amway、custom
  pos         INTEGER,                                 -- 排第幾；null＝照內建的
  label       TEXT,                                    -- 改過的名稱；null＝照內建的
  help        TEXT,
  type        TEXT,                                    -- 自訂欄位才有：text、textarea、select、tags、date、url
  options_json TEXT,                                   -- select 的選項
  max_len     INTEGER,
  custom      INTEGER NOT NULL DEFAULT 0 CHECK (custom IN (0, 1)),
  active      INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  shown       INTEGER CHECK (shown IN (0, 1)),         -- 自訂欄位一開始公開還是隱藏
  updated_at  TEXT NOT NULL,
  by_id       TEXT
);
-- 少用的欄位值（座右銘、自我介紹、學歷、興趣…）。電話、生日、聯絡信箱在保險箱，不會寫到這裡。
CREATE TABLE field_values (
  member_id  TEXT NOT NULL,
  key        TEXT NOT NULL,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  app        TEXT,                                     -- 在哪一款 App 改的
  PRIMARY KEY (member_id, key)
) WITHOUT ROWID;
CREATE INDEX field_values_key ON field_values (key); -- 詞庫改名時，用到這個詞的人一起改
-- 每一欄要不要公開（沒寫＝照這一欄的預設）。
CREATE TABLE field_shown (
  member_id  TEXT NOT NULL,
  key        TEXT NOT NULL,
  shown      INTEGER NOT NULL CHECK (shown IN (0, 1)),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (member_id, key)
) WITHOUT ROWID;

-- 審核申請（中心、獎銜；開關打開時還有「會員消費者」）：現在的值在 persons／dists，申請和歷史在這裡，兩邊分開。
CREATE TABLE requests (
  id         TEXT PRIMARY KEY,
  member_id  TEXT NOT NULL,
  field      TEXT NOT NULL CHECK (field IN ('center', 'rank', 'consumer')),
  value      TEXT,                                     -- 要改成什麼：中心編號或獎銜代碼；text 有字時是 null；consumer 是空的
  text       TEXT,                                     -- 無、不知道、清單以外的中心名稱
  state      TEXT NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting', 'approved', 'rejected', 'replaced', 'withdrawn')),
  unit       TEXT,                                     -- 哪個中心的審核員、會長可以按；null＝只有總部
  app        TEXT,
  created_at TEXT NOT NULL,
  decided_at TEXT,
  decided_by TEXT,                                     -- 誰按的；自動通過的是 null
  final      TEXT,                                     -- 按的人改成別的值再通過時，記最後用哪一個
  why        TEXT                                      -- 自動通過的原因（invite＝和邀請人同中心、couple＝配偶共用獎銜）或退回說明
);
CREATE UNIQUE INDEX requests_one ON requests (member_id, field) WHERE state = 'waiting'; -- 同一欄只會有一件在等
CREATE INDEX requests_queue ON requests (state, unit, created_at);
CREATE INDEX requests_member ON requests (member_id, created_at);

-- 邀請卡：先幫朋友填好名字、中心、獎銜，他登入後直接帶進來（中心和獎銜照樣要有人按）。
CREATE TABLE invite_cards (
  id         TEXT PRIMARY KEY,                         -- 網址裡的代碼
  by_id      TEXT NOT NULL,
  name       TEXT,
  identity   TEXT CHECK (identity IN ('business', 'consumer', 'non_amway')),
  unit       TEXT,
  rank       TEXT,
  note       TEXT,
  max_uses   INTEGER NOT NULL DEFAULT 1,
  uses       INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT,
  created_at TEXT NOT NULL,
  ended_at   TEXT
);
CREATE INDEX invite_cards_by ON invite_cards (by_id, created_at);
CREATE TABLE invite_uses (
  card      TEXT NOT NULL,
  member_id TEXT NOT NULL,
  at        TEXT NOT NULL,
  PRIMARY KEY (card, member_id)
) WITHOUT ROWID;
CREATE INDEX invite_uses_member ON invite_uses (member_id);

-- 協助窗口：超級管理員指定某個人負責某個中心、上手、會後會小組或個別會員，可以看、可以代改（直接生效）。
CREATE TABLE helpers (
  member_id TEXT NOT NULL,                             -- 負責的人
  scope     TEXT NOT NULL CHECK (scope IN ('center', 'diamond', 'platinum', 'meeting', 'member')),
  target    TEXT NOT NULL,                             -- 中心編號、會員編號，或整理過的名字
  label     TEXT NOT NULL,
  at        TEXT NOT NULL,
  by_id     TEXT,
  PRIMARY KEY (member_id, scope, target)
) WITHOUT ROWID;
CREATE INDEX helpers_target ON helpers (scope, target);
-- 把好幾種寫法合成一組（上手、會後會小組還只有文字的時候用）。
CREATE TABLE name_merges (
  scope     TEXT NOT NULL CHECK (scope IN ('center', 'diamond', 'platinum', 'meeting')),
  norm      TEXT NOT NULL,
  to_norm   TEXT NOT NULL,
  to_label  TEXT NOT NULL,
  at        TEXT NOT NULL,
  by_id     TEXT,
  PRIMARY KEY (scope, norm)
) WITHOUT ROWID;
-- 認名字：會員打的上手文字，建議是哪一位；由杜杜龍按對或不對。沒按之前，名字寫法一樣就算。
CREATE TABLE name_links (
  norm       TEXT PRIMARY KEY,
  text       TEXT NOT NULL,                            -- 會員打的原文（最多人用的那一種）
  suggest_id TEXT,                                     -- 建議是哪一位
  reason     TEXT,                                     -- 為什麼這樣建議
  state      TEXT NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting', 'yes', 'no')),
  target_id  TEXT,                                     -- 杜杜龍決定是哪一位
  at         TEXT NOT NULL,
  by_id      TEXT
);
CREATE INDEX name_links_state ON name_links (state, at);
CREATE INDEX name_links_suggest ON name_links (suggest_id) WHERE suggest_id IS NOT NULL;
CREATE INDEX name_links_target ON name_links (target_id) WHERE target_id IS NOT NULL;
-- 像同一個人的兩個帳號：系統只列出來，由杜杜龍決定要不要合起來。
CREATE TABLE dup_pairs (
  a          TEXT NOT NULL,                            -- 兩個編號，小的在前
  b          TEXT NOT NULL,
  why        TEXT NOT NULL,                            -- name、legal、number、contact
  state      TEXT NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting', 'merged', 'different')),
  at         TEXT NOT NULL,
  by_id      TEXT,
  PRIMARY KEY (a, b)
) WITHOUT ROWID;
CREATE INDEX dup_pairs_state ON dup_pairs (state, at);
CREATE INDEX dup_pairs_b ON dup_pairs (b);

-- 打字提示的詞庫（頭銜、公司、興趣、學校、系所、行業…）。中心、系統、上手不在這裡：那些是真正的資料。
CREATE TABLE terms (
  pool       TEXT NOT NULL,
  norm       TEXT NOT NULL,
  term       TEXT NOT NULL,
  uses       INTEGER NOT NULL DEFAULT 0,
  pos        INTEGER NOT NULL DEFAULT 0,               -- 自己排的順序；0＝照用過幾次排
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (pool, norm)
) WITHOUT ROWID;

-- 社群連結
CREATE TABLE social_platforms (
  key        TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  pos        INTEGER NOT NULL DEFAULT 0,
  icon       TEXT,                                     -- 內建圖示的名字
  icon_key   TEXT,                                     -- 後台換過的圖示（R2）
  icon_type  TEXT,
  icon_ver   INTEGER NOT NULL DEFAULT 1,
  custom     INTEGER NOT NULL DEFAULT 0 CHECK (custom IN (0, 1)), -- 1＝會員自己取名字、放圖示
  active     INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  updated_at TEXT NOT NULL
);
CREATE TABLE social_links (
  id         TEXT PRIMARY KEY,
  member_id  TEXT NOT NULL,
  platform   TEXT NOT NULL,
  url        TEXT NOT NULL,
  label      TEXT,
  icon_key   TEXT,                                     -- 自己放的小圖示（R2）
  icon_type  TEXT,
  pos        INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX social_links_member ON social_links (member_id, pos);
CREATE INDEX social_links_platform ON social_links (platform);
