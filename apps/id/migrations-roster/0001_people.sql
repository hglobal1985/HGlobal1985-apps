-- 名冊（hg-roster）：大家看得到的會員資料。電話、生日、信箱、登入方式一律不在這裡（在保險箱 hg-vault）。
-- 「名冊窗口」只接這一個資料庫，而且只會查；會改的只有會員中心。
-- 時間＝UTC 的 ISO 文字；是非＝0／1；人的編號沿用舊的 member_id，永遠不變。

-- 人：會員和「人名簿」（還沒註冊的人）同一張。註冊時只是 registered 變成 1，編號不變。
CREATE TABLE persons (
  id                TEXT PRIMARY KEY,
  registered        INTEGER NOT NULL DEFAULT 1 CHECK (registered IN (0, 1)),
  state             TEXT NOT NULL DEFAULT 'ok' CHECK (state IN ('ok', 'off', 'gone')), -- off 停用；gone 已刪除或併到別的帳號
  merged_into       TEXT,                              -- 併到哪個帳號（只有 gone 才有）
  name              TEXT NOT NULL,                     -- 會員：登入方式帶來的暱稱（只留著，任何畫面都不顯示）；人名簿的人：名字
  short             TEXT,                              -- 夫妻寫在一起時用的短名字；沒有就用名字
  legal_name        TEXT,                              -- 本名
  -- 大家看到的名字：會員一律是本名（2026-12-12 永久規定，全站只用本名），還沒填就明白寫出來；人名簿的人是名字。由資料庫算，每個地方才會一樣
  display           TEXT GENERATED ALWAYS AS (CASE WHEN registered = 0 THEN name ELSE COALESCE(NULLIF(legal_name, ''), '（未填本名）') END) VIRTUAL,
  avatar            TEXT,                              -- 頭像網址
  avatar_key        TEXT,                              -- 頭像在 R2 的鑰匙（自己上傳的才有）
  avatar_from       TEXT CHECK (avatar_from IN ('upload', 'login')), -- 自己上傳的／登入方式帶來的
  country           TEXT,                              -- 居住國家（ISO 二碼）
  identity          TEXT CHECK (identity IN ('business', 'consumer', 'non_amway')), -- 他自己選的身分；null＝還沒選
  passed            INTEGER NOT NULL DEFAULT 0 CHECK (passed IN (0, 1)), -- 1＝這個身分算數（事業經營者要有人按過中心）
  passed_by         TEXT CHECK (passed_by IN ('review', 'invite', 'legacy', 'auto', 'staff')), -- 怎麼算數的：有人按／和邀請人同中心／搬家前就在看，還沒有人按過／不用審／後台直接設定
  -- 三種身分：一律由資料庫算，程式不能自己寫，才不會有一處忘了改
  kind              TEXT GENERATED ALWAYS AS (CASE WHEN passed = 1 AND identity = 'business' THEN 'partner' WHEN passed = 1 AND identity = 'consumer' THEN 'consumer' ELSE 'outsider' END) VIRTUAL,
  system            TEXT,                              -- 培訓系統（units.id）；不在清單上的寫在 system_text
  system_text       TEXT,                              -- 無、不知道，或清單以外的系統名稱
  unit              TEXT,                              -- 已經通過的中心（units.id）
  unit_text         TEXT,                              -- 無、不知道，或搬家時不在清單上的中心名稱
  dist              TEXT NOT NULL,                     -- 直銷權（夫妻兩個人指到同一筆）
  rank_own          TEXT,                              -- 夫妻「各自維持」時自己的獎銜；平常是空的
  badge_set         TEXT,                              -- 自己挑的獎章樣式；沒挑＝預設
  titles_json       TEXT NOT NULL DEFAULT '[]',        -- 頭銜（顯示用，可以好幾個）
  founder           INTEGER NOT NULL DEFAULT 0 CHECK (founder IN (0, 1)), -- 寰宇創辦人
  since             TEXT,                              -- 加入日期 YYYY-MM-DD（只知道年份時是 YYYY）
  number_unknown    INTEGER NOT NULL DEFAULT 0 CHECK (number_unknown IN (0, 1)), -- 會員消費者勾了「不知道編號」
  indexable         INTEGER NOT NULL DEFAULT 0 CHECK (indexable IN (0, 1)), -- 個人頁要不要給搜尋引擎收錄
  invited_by        TEXT,                              -- 是誰邀請來的
  setup_at          TEXT,                              -- 第一次的資料什麼時候填好；null＝還沒填
  notice_ver        TEXT,                              -- 看過哪一版的個資說明
  signed_out_before TEXT,                              -- 這個時間以前的登入全部無效（登出全部、停用）
  source            TEXT,                              -- 人名簿：哪一款 App 建立的
  ver               INTEGER NOT NULL DEFAULT 1,        -- 名片有任何改變就加一
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL
);
CREATE INDEX persons_list ON persons (state, registered, id);
CREATE INDEX persons_unit ON persons (unit, state);
CREATE INDEX persons_dist ON persons (dist);
CREATE INDEX persons_merged ON persons (merged_into) WHERE merged_into IS NOT NULL;
CREATE INDEX persons_invited ON persons (invited_by) WHERE invited_by IS NOT NULL;
CREATE INDEX persons_unpassed ON persons (id) WHERE passed_by = 'legacy';
CREATE INDEX persons_system ON persons (system) WHERE system IS NOT NULL;
CREATE INDEX persons_system_text ON persons (system_text) WHERE system_text IS NOT NULL;
CREATE INDEX persons_unit_text ON persons (unit_text) WHERE unit_text IS NOT NULL;
-- 詞庫改名時要找出誰填過這個職稱
CREATE INDEX persons_titled ON persons (id) WHERE titles_json <> '[]';

-- 公開代碼（個人頁網址，例 TW1234567）：現在的和以前的都在，舊名片網址永遠打得開。
CREATE TABLE person_codes (
  code       TEXT PRIMARY KEY,                         -- 一律大寫
  member_id  TEXT NOT NULL,
  kind       TEXT NOT NULL CHECK (kind IN ('auto', 'number', 'old')), -- 系統配的／由會員編號組成／以前用過的
  now        INTEGER NOT NULL DEFAULT 0 CHECK (now IN (0, 1)),        -- 1＝現在用這一個
  created_at TEXT NOT NULL
);
CREATE INDEX person_codes_member ON person_codes (member_id, now);

-- 名字的每一種寫法（整理過的）：搜尋、認上手、找重複的人用。只是線索，不能拿來當身分，允許同名。
CREATE TABLE person_names (
  norm      TEXT NOT NULL,                             -- 整理過的寫法（全形變半形、小寫、空白合併）
  member_id TEXT NOT NULL,
  name      TEXT NOT NULL,
  kind      TEXT NOT NULL CHECK (kind IN ('name', 'legal', 'alias', 'old', 'couple')), -- 暱稱（人名簿的人是名字）／本名／其他寫法／以前的名字／夫妻寫在一起的名字
  PRIMARY KEY (norm, member_id, kind)
) WITHOUT ROWID;
CREATE INDEX person_names_member ON person_names (member_id);
-- 打一部分的字就找得到人：把「林示範」拆成「林示範、示範、範」各存一筆，打「示範」時直接翻到那一段，不用整張表看過去。
-- 只放大家看得到的名字、其他寫法和公開代碼；會員的暱稱不放進來。
CREATE TABLE person_parts (
  part      TEXT NOT NULL,
  member_id TEXT NOT NULL,
  PRIMARY KEY (part, member_id)
) WITHOUT ROWID;
CREATE INDEX person_parts_member ON person_parts (member_id);

-- 直銷權：安麗會員編號和獎銜都記在這裡。夫妻兩個人指到同一筆，獎銜和編號天生就一樣，不用再同步。
CREATE TABLE dists (
  id         TEXT PRIMARY KEY,
  rank       TEXT,                                     -- 已經通過的獎銜代碼
  rank_mode  TEXT NOT NULL DEFAULT 'shared' CHECK (rank_mode IN ('shared', 'separate')), -- 夫妻共用獎銜／各自維持
  first_id   TEXT,                                     -- 夫妻寫在一起時，誰排前面
  label      TEXT,                                     -- 夫妻寫在一起時的簡稱；沒有就用「甲&乙」
  bound_at   TEXT,                                     -- 什麼時候綁成夫妻
  bound_by   TEXT CHECK (bound_by IN ('member', 'staff', 'move')), -- 會員自己按的／後台登記的／搬家帶來的
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX dists_first ON dists (first_id) WHERE first_id IS NOT NULL;
CREATE INDEX dists_bound ON dists (bound_at) WHERE bound_at IS NOT NULL;
-- 安麗會員編號：第一組（pos 0）用來組個人頁網址；別的國家的編號排在後面。
CREATE TABLE dist_numbers (
  dist       TEXT NOT NULL,
  pos        INTEGER NOT NULL,
  country    TEXT NOT NULL,                            -- ISO 二碼
  number     TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (dist, pos)
) WITHOUT ROWID;
CREATE INDEX dist_numbers_number ON dist_numbers (number, country); -- 刻意不限制唯一：重複的編號要問「你們是夫妻嗎？」

-- 上手：每一種一筆，連到對方的固定編號；連不到的先留著他打的字。
CREATE TABLE uplines (
  member_id  TEXT NOT NULL,
  kind       TEXT NOT NULL CHECK (kind IN ('referrer', 'platinum', 'diamond', 'crown', 'meeting')), -- 推薦人／上手白金／上手鑽石／皇冠大使／會後會小組白金領導人
  target_id  TEXT,                                     -- 對方（夫妻任一位）
  text       TEXT,                                     -- 他打的字（連到人以後留著原來的寫法）
  norm       TEXT,                                     -- 整理過的寫法：以後有同名的人註冊，就靠它接上
  state      TEXT NOT NULL CHECK (state IN ('linked', 'text', 'none', 'unknown', 'varies', 'refused')), -- 確定是誰／只有文字（target_id 有值＝名字寫法一樣先當他，還沒有人按過對）／無／不知道／不固定／對方說不是我的團隊
  updated_at TEXT NOT NULL,
  PRIMARY KEY (member_id, kind)
) WITHOUT ROWID;
CREATE INDEX uplines_target ON uplines (target_id, kind) WHERE target_id IS NOT NULL;
CREATE INDEX uplines_text ON uplines (norm) WHERE state = 'text';
CREATE INDEX uplines_kind ON uplines (kind, state);

-- 組織：總部＞系統＞中心＞小組。編號由第一次的名字算出來，之後永遠不變；改名只改這裡一個地方。
CREATE TABLE units (
  id          TEXT PRIMARY KEY,
  kind        TEXT NOT NULL CHECK (kind IN ('hq', 'system', 'center', 'group')),
  name        TEXT NOT NULL,
  parent      TEXT,
  pos         INTEGER NOT NULL DEFAULT 0,
  active      INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  hglobal     INTEGER NOT NULL DEFAULT 0 CHECK (hglobal IN (0, 1)), -- 系統：是不是寰宇自己的
  merged_into TEXT,                                    -- 併到哪個單位
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);
CREATE INDEX units_parent ON units (parent, pos);
-- 單位的每一種寫法（含以前的名字）：別的 App 用名字問的時候認得出來。
CREATE TABLE unit_names (
  norm    TEXT NOT NULL,
  kind    TEXT NOT NULL CHECK (kind IN ('hq', 'system', 'center', 'group')),
  unit    TEXT NOT NULL,
  name    TEXT NOT NULL,
  PRIMARY KEY (kind, norm)
) WITHOUT ROWID;
CREATE INDEX unit_names_unit ON unit_names (unit);

-- 職務（八種）。unit＝負責哪個中心；總部的職務（超級管理員、總部秘書）是空字串。
CREATE TABLE roles (
  member_id TEXT NOT NULL,
  role      TEXT NOT NULL CHECK (role IN ('super_admin', 'secretary', 'reviewer', 'president', 'course', 'sound', 'ticket', 'activity')),
  unit      TEXT NOT NULL DEFAULT '',
  at        TEXT NOT NULL,
  by_id     TEXT,
  PRIMARY KEY (member_id, role, unit)
) WITHOUT ROWID;
CREATE INDEX roles_role ON roles (role, unit);

-- 獎銜階梯。level 越大越高，0＝無。
CREATE TABLE ranks (
  code   TEXT PRIMARY KEY,
  name   TEXT NOT NULL,
  level  INTEGER NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
);
CREATE INDEX ranks_level ON ranks (level);
-- 獎章圖有好幾套（2019 實拍、2019 平面、2016…），會員可以挑自己喜歡的那一套。
CREATE TABLE badge_sets (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  pos        INTEGER NOT NULL DEFAULT 0,
  is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
  display    INTEGER NOT NULL DEFAULT 48,              -- 獎章本身要顯示多寬（以基準寬 48 換算）
  updated_at TEXT NOT NULL
);
CREATE TABLE badges (
  set_id       TEXT NOT NULL,
  rank         TEXT NOT NULL,
  image_key    TEXT NOT NULL,                          -- 圖檔在 R2 的鑰匙；每換一次圖就是新的一個，按復原才拿得回舊圖
  image_of     TEXT,                                   -- 借用哪個獎銜的圖（還沒有自己的圖）
  version      INTEGER NOT NULL DEFAULT 1,             -- 換圖就加一，網址跟著變，舊快取才不會一直出現
  width        INTEGER NOT NULL,
  height       INTEGER NOT NULL,
  art_left     INTEGER NOT NULL,                       -- 獎章本身在圖裡的範圍
  art_top      INTEGER NOT NULL,
  art_right    INTEGER NOT NULL,
  art_bottom   INTEGER NOT NULL,
  plate        INTEGER NOT NULL DEFAULT 0,             -- 獎章沿斜邊量的真實寬度；0＝沒量過
  full_left    INTEGER NOT NULL DEFAULT -1,            -- 含陰影的範圍；-1＝沒量過
  full_top     INTEGER NOT NULL DEFAULT -1,
  full_right   INTEGER NOT NULL DEFAULT -1,
  full_bottom  INTEGER NOT NULL DEFAULT -1,
  updated_at   TEXT NOT NULL,
  PRIMARY KEY (set_id, rank)
) WITHOUT ROWID;
