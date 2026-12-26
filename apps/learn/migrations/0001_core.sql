-- 核心資料表（帶頭的人改）。規矩見 docs/new/03-資料表.md：時間存 ISO（UTC）、日期存台灣的 YYYY-MM-DD、是非存 0／1、JSON 欄位 _json 結尾、R2 鑰匙 _key 結尾。

-- ───────────── 地基 ─────────────
-- 版本號：大家都看得到的內容一改就加一，每個執行個體看到號碼變了就換掉記憶體裡的舊資料。
CREATE TABLE versions (k TEXT PRIMARY KEY, n INTEGER NOT NULL) WITHOUT ROWID;
CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  ver INTEGER NOT NULL DEFAULT 1,       -- 儲存時要帶著看到的 ver，不一樣＝有人先改過了
  updated_at TEXT NOT NULL,
  by_id TEXT NOT NULL DEFAULT ''
) WITHOUT ROWID;
-- 登入的抄本（正本在會員中心）。只有 packages/member-kit/src/session.ts 可以寫；欄位要和那裡的 SESSION_SQL 一樣。
CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  member_id TEXT NOT NULL,
  device TEXT NOT NULL DEFAULT '',
  platform TEXT NOT NULL DEFAULT 'web',
  card_json TEXT NOT NULL,
  card_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  seen_on TEXT NOT NULL,
  revoked_at TEXT
);
CREATE INDEX sessions_member ON sessions(member_id);
CREATE TABLE audit (
  id INTEGER PRIMARY KEY,
  at TEXT NOT NULL,
  by_id TEXT NOT NULL,
  action TEXT NOT NULL,
  kind TEXT NOT NULL,
  target_id TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT ''
);
CREATE INDEX audit_target ON audit(kind, target_id, id);
CREATE INDEX audit_by ON audit(by_id, id);
CREATE TABLE undo (
  id TEXT PRIMARY KEY,
  by_id TEXT NOT NULL,
  at TEXT NOT NULL,
  until TEXT NOT NULL,
  kind TEXT NOT NULL,
  label TEXT NOT NULL,
  data_json TEXT NOT NULL,
  used_at TEXT
);
CREATE INDEX undo_until ON undo(until);
CREATE TABLE jobs (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  key TEXT NOT NULL UNIQUE,             -- 同一件事的代號，不會排兩次
  lane TEXT NOT NULL,                   -- fast／heavy
  payload_json TEXT NOT NULL,
  status TEXT NOT NULL,                 -- wait／run／done／fail
  run_at TEXT NOT NULL,
  tries INTEGER NOT NULL DEFAULT 0,
  again INTEGER NOT NULL DEFAULT 0,     -- 做的時候又有人排同一件：做完再做一次
  locked_until TEXT,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  done_at TEXT
);
CREATE INDEX jobs_due ON jobs(status, run_at);
CREATE INDEX jobs_kind ON jobs(kind, status, created_at);
CREATE TABLE crons (
  name TEXT PRIMARY KEY,
  last_run_at TEXT,
  locked_until TEXT,
  last_ok_at TEXT,
  last_error TEXT,
  note TEXT NOT NULL DEFAULT '',
  ms INTEGER NOT NULL DEFAULT 0
) WITHOUT ROWID;
CREATE TABLE errors (
  day TEXT NOT NULL,
  sig TEXT NOT NULL,
  src TEXT NOT NULL,
  message TEXT NOT NULL,
  sample_json TEXT NOT NULL,
  n INTEGER NOT NULL,
  first_at TEXT NOT NULL,
  last_at TEXT NOT NULL,
  PRIMARY KEY (day, sig)
) WITHOUT ROWID;

-- 兩個帳號合併時的留底（七天內可以拆回，三十天後清掉）。
CREATE TABLE merge_rows (
  id INTEGER PRIMARY KEY,
  merge_key TEXT NOT NULL,              -- 這次合併的編號
  tbl TEXT NOT NULL,
  col TEXT NOT NULL,
  moved INTEGER NOT NULL,               -- 1＝搬過去了；0＝對方本來就有同一筆，這一筆收起來了；2＝合成一筆以前，對方原本的樣子
  row_json TEXT NOT NULL,
  at TEXT NOT NULL
);
CREATE INDEX merge_rows_key ON merge_rows(merge_key, tbl, col);
CREATE INDEX merge_rows_at ON merge_rows(at);

-- ───────────── 內容：品牌、系列、課程、區塊、教材 ─────────────
CREATE TABLE brands (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  pos INTEGER NOT NULL DEFAULT 0,
  cats_json TEXT NOT NULL DEFAULT '[]', -- 這個品牌對應的分類名稱（自動歸類用）
  logo_key TEXT,
  bg_key TEXT,
  bg_color TEXT NOT NULL DEFAULT '#FFFFFF',
  bg_color_dark TEXT,                   -- 深色畫面用的底色；沒有＝用同一個
  art_ver INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE series (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  shown_name TEXT NOT NULL DEFAULT '',  -- 清單上另外顯示的名稱（空白＝用 name）
  pos INTEGER NOT NULL DEFAULT 0,       -- 找課裡系列卡的順序
  list_type TEXT NOT NULL DEFAULT 'mixed', -- mixed 混合／shorts 短片／theme 主題
  sheet_title TEXT NOT NULL DEFAULT 'date', -- 清單每一列的標題：date 日期／name 名稱／month 年月
  sheet_order TEXT NOT NULL DEFAULT 'desc',
  sheet_strip TEXT NOT NULL DEFAULT '', -- 清單標題要去掉的字
  url_mode TEXT NOT NULL DEFAULT 'number', -- 底下課程的網址自動怎麼取：number／year／month
  show_in_all INTEGER NOT NULL DEFAULT 1,
  guidance_unit TEXT NOT NULL DEFAULT '', -- 指導單位
  host_name TEXT NOT NULL DEFAULT '',   -- 預設的主辦單位（中心的編號在 host_unit_id）
  host_unit_id TEXT,
  template_json TEXT NOT NULL DEFAULT '{}', -- 新課程的預設值（建立時套用）
  edm_key TEXT,
  cover_key TEXT,
  cover_rect_json TEXT,
  edm_view_y REAL NOT NULL DEFAULT 0,
  art_ver INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE courses (
  id TEXT PRIMARY KEY,
  no INTEGER NOT NULL UNIQUE,           -- 流水號：沒有自己的網址時用 /course/<no>
  kind TEXT NOT NULL,                   -- course 課程／list 教材清單
  head TEXT NOT NULL,                   -- 找課的哪一列：courses 寰宇課程／amway 安麗官方資源／brands 安麗品牌館
  status TEXT NOT NULL DEFAULT 'published', -- draft／published／archived
  title TEXT NOT NULL,
  about TEXT NOT NULL DEFAULT '',       -- 課程說明
  cats_json TEXT NOT NULL DEFAULT '[]', -- 分類（推薦、搜尋、三種身分看得到什麼都用它）
  series_id TEXT REFERENCES series(id),
  series_hidden INTEGER NOT NULL DEFAULT 0, -- 系列頁上單獨藏起這一張（其他地方照常）
  list_type TEXT NOT NULL DEFAULT 'mixed',
  pos INTEGER NOT NULL DEFAULT 0,
  -- 誰能看、要不要報名
  scope TEXT NOT NULL DEFAULT 'all',    -- all／members／hglobal／center／link_login／link_guest
  min_rank TEXT NOT NULL DEFAULT 'none',
  president_ok INTEGER NOT NULL DEFAULT 0, -- 會長不受獎銜限制
  invite_only INTEGER NOT NULL DEFAULT 0,
  invite_code TEXT NOT NULL DEFAULT '',
  price_twd INTEGER NOT NULL DEFAULT 0,
  price_tba INTEGER NOT NULL DEFAULT 0, -- 費用待定
  early_price_twd INTEGER,              -- 早鳥價和到期日（含當天）
  early_until TEXT,
  diamond_free INTEGER NOT NULL DEFAULT 0,
  pay_note TEXT NOT NULL DEFAULT '',
  -- 日期、地點、主辦
  starts_on TEXT,
  ends_on TEXT,
  location TEXT NOT NULL DEFAULT '',
  no_location INTEGER NOT NULL DEFAULT 0,
  online INTEGER NOT NULL DEFAULT 0,
  guidance_unit TEXT NOT NULL DEFAULT '',
  -- 畫面
  url_name TEXT,                        -- 自己的網址（主辦中心底下的第二段）
  mat_url TEXT,                         -- 自己的網址（系列底下的第二段）
  chapter_covers INTEGER NOT NULL DEFAULT 0,
  block_photos INTEGER NOT NULL DEFAULT 0,
  show_dates INTEGER NOT NULL DEFAULT 0,
  sheet_strip TEXT NOT NULL DEFAULT '',
  tint TEXT NOT NULL DEFAULT 'sage',    -- 沒有封面時文字封面的顏色
  edm_key TEXT,
  cover_key TEXT,
  cover_rect_json TEXT,
  edm_view_y REAL NOT NULL DEFAULT 0,
  art_ver INTEGER NOT NULL DEFAULT 0,
  ver INTEGER NOT NULL DEFAULT 1,       -- 發布時要帶著看到的 ver，不一樣＝有人先改過了
  by_id TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  edited_by TEXT NOT NULL DEFAULT '',
  edited_at TEXT
);
CREATE INDEX courses_series ON courses(series_id);
CREATE TABLE course_hosts (            -- 主辦單位：第一個決定網址
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  pos INTEGER NOT NULL,
  unit_id TEXT,                         -- 名冊的中心／總部編號；外面的單位沒有編號，只有名字
  name TEXT NOT NULL,
  PRIMARY KEY (course_id, pos)
) WITHOUT ROWID;
CREATE INDEX course_hosts_unit ON course_hosts(unit_id);
CREATE TABLE course_brands (
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  pos INTEGER NOT NULL,
  brand_id TEXT NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
  PRIMARY KEY (course_id, pos)
) WITHOUT ROWID;
CREATE TABLE blocks (                  -- 課程裡的區塊（章節）
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT '',       -- 可以有換行（封面文字用）；空白＝不顯示
  pos INTEGER NOT NULL,
  in_sheet INTEGER NOT NULL DEFAULT 1,  -- 出不出現在系列清單
  cats_json TEXT NOT NULL DEFAULT '[]',
  link_block_id TEXT,                   -- 內容來自別的清單的這個區塊（自己沒有教材）
  cover_key TEXT,
  poster_key TEXT,
  art_ver INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX blocks_course ON blocks(course_id, pos);
CREATE INDEX blocks_link ON blocks(link_block_id) WHERE link_block_id IS NOT NULL;
CREATE TABLE block_brands (
  block_id TEXT NOT NULL REFERENCES blocks(id) ON DELETE CASCADE,
  pos INTEGER NOT NULL,
  brand_id TEXT NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
  PRIMARY KEY (block_id, pos)
) WITHOUT ROWID;
CREATE TABLE lessons (                 -- 教材
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  block_id TEXT REFERENCES blocks(id),  -- 沒有區塊的排在最前面
  pos INTEGER NOT NULL,
  title TEXT NOT NULL,
  play_id TEXT NOT NULL,                -- 播放編號：同一支影片、同一段起訖＝同一個，讚、留言、進度都記在它上面
  media_id TEXT REFERENCES media(id),   -- 影片或聲音；沒有＝只有附件或連結
  start_sec INTEGER,
  end_sec INTEGER,
  minutes INTEGER NOT NULL DEFAULT 0,
  happened_on TEXT,                     -- 這一場是哪一天
  is_full INTEGER NOT NULL DEFAULT 0,   -- 整堂課的完整版影片（不算在堂數裡）
  full_mark INTEGER NOT NULL DEFAULT 0, -- 這支教材標「完整版」
  is_lead INTEGER NOT NULL DEFAULT 0,   -- 封面和卡片寫這一支的分享人
  is_topic INTEGER NOT NULL DEFAULT 0,  -- 主題
  is_summary INTEGER NOT NULL DEFAULT 0, -- 總結
  is_short INTEGER NOT NULL DEFAULT 0,
  short_manual INTEGER NOT NULL DEFAULT 0, -- 是不是短片由人指定，不再自動判斷
  open_new INTEGER,                     -- 附件點了開新視窗；空白＝照種類
  cover_key TEXT,                       -- 自己上傳的封面；沒有＝用下面的截圖
  still_key TEXT,                       -- 開頭那一格的截圖（自動抓的）
  still_src TEXT,
  thumb_sec REAL,                       -- 人指定的封面秒數
  ai_sec REAL,                          -- AI 挑的精彩秒數（短影音從這裡開始）
  art_ver INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT ''
);
CREATE INDEX lessons_course ON lessons(course_id, pos);
CREATE INDEX lessons_block ON lessons(block_id);
CREATE INDEX lessons_play ON lessons(play_id);
CREATE INDEX lessons_media ON lessons(media_id);
CREATE TABLE share_nos (               -- 分享網址後面的編號（課程網址?5、?b=2）：給過的號碼永遠不變、不收回
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE, -- 在哪一門課的頁面上（連結區塊的教材，在連過去的那門課也有自己的號碼）
  kind TEXT NOT NULL,                   -- l＝教材、b＝區塊
  no INTEGER NOT NULL,
  target_id TEXT NOT NULL,              -- 教材或區塊；刪掉的也留著，號碼才不會給別人
  PRIMARY KEY (course_id, kind, no)
) WITHOUT ROWID;
CREATE INDEX share_nos_target ON share_nos(course_id, kind, target_id); -- 同一門課裡兩支重複的合併以後，兩個號碼都指到留下的那一支
CREATE TABLE media (                   -- 一支影片或聲音（好幾筆教材可以共用）
  id TEXT PRIMARY KEY,                  -- yt:編號／mux:編號／gj:編號（乾淨世界）／r2:鑰匙
  type TEXT NOT NULL,                   -- youtube／mux／gj／audio／clip
  ref TEXT NOT NULL,
  seconds INTEGER NOT NULL DEFAULT 0,
  ratio REAL,                           -- 寬÷高
  title TEXT NOT NULL DEFAULT '',       -- 影片原本的標題
  hls TEXT,                             -- 直接播放的網址（乾淨世界這種）
  poster TEXT,
  stills_json TEXT,                     -- 比對重複影片用的指紋
  checked_at TEXT,
  dead_at TEXT,                         -- 發現打不開的時間；空白＝正常
  dead_why TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT ''
);
CREATE INDEX media_dead ON media(dead_at) WHERE dead_at IS NOT NULL;
CREATE TABLE attachments (
  id TEXT PRIMARY KEY,
  lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  main INTEGER NOT NULL DEFAULT 1,      -- 1＝這筆教材本身；0＝另外附的
  pos INTEGER NOT NULL DEFAULT 0,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,                   -- file／link
  type TEXT NOT NULL,                   -- ppt、pdf、youtube、ishare、google_drive…（決定圖示）
  file_key TEXT,
  hash TEXT,                            -- 檔案內容的指紋（同一份內容只存一份）
  url TEXT,
  size INTEGER NOT NULL DEFAULT 0,
  content_type TEXT NOT NULL DEFAULT '',
  by_id TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX attachments_lesson ON attachments(lesson_id, main, pos);
CREATE INDEX attachments_hash ON attachments(hash) WHERE hash IS NOT NULL;

-- 上台的人。編號和名冊的人名簿一樣；還沒對到人名簿的用自己的編號（u- 開頭）。
CREATE TABLE people (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  code TEXT,                            -- 個人頁網址（現在用的；全部的名稱在 slugs）
  member_id TEXT,                       -- 對到的會員（確認過才有）
  rank TEXT NOT NULL DEFAULT '',        -- 新增教材時預設帶出來的獎銜、職稱
  title TEXT NOT NULL DEFAULT '',
  ask_off INTEGER NOT NULL DEFAULT 0,   -- 本人關掉「問 AI 講師」
  skip_json TEXT NOT NULL DEFAULT '[]', -- 後台按過「不是他」的會員編號：不再建議
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX people_member ON people(member_id) WHERE member_id IS NOT NULL;
CREATE TABLE person_names (            -- 每一種寫法指到同一個人（key＝去空白、統一大小寫）
  key TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  name TEXT NOT NULL
) WITHOUT ROWID;
CREATE INDEX person_names_person ON person_names(person_id);
CREATE TABLE person_photos (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  orig_key TEXT,
  crop_json TEXT,
  cover_key TEXT NOT NULL,
  art_ver INTEGER NOT NULL DEFAULT 1,
  by_id TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);
CREATE INDEX person_photos_person ON person_photos(person_id);
CREATE TABLE lesson_people (           -- 這筆教材是誰分享的；獎銜、職稱是上台當時的
  lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  pos INTEGER NOT NULL,
  person_id TEXT NOT NULL REFERENCES people(id),
  role TEXT NOT NULL DEFAULT 'speaker', -- speaker 分享人／host 主持人
  rank TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  face INTEGER NOT NULL DEFAULT 0,      -- 1＝封面用這個人的照片
  PRIMARY KEY (lesson_id, pos)
) WITHOUT ROWID;
CREATE INDEX lesson_people_person ON lesson_people(person_id);

-- 網址：第一段（/013、/u40、/speaker001）和第二段（中心或系列底下的課程）。moved=1＝舊名稱，打開會轉到現在的。
CREATE TABLE slugs (
  slug TEXT PRIMARY KEY COLLATE NOCASE,
  kind TEXT NOT NULL,                   -- center／series／person／cat（分類，target_id 放名字）
  target_id TEXT NOT NULL,
  moved INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
) WITHOUT ROWID;
CREATE INDEX slugs_target ON slugs(kind, target_id);
CREATE TABLE course_slugs (
  scope_id TEXT NOT NULL,               -- 中心或系列的編號
  name TEXT NOT NULL COLLATE NOCASE,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  moved INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (scope_id, name)
) WITHOUT ROWID;
CREATE INDEX course_slugs_course ON course_slugs(course_id);

-- ───────────── 權限、報名 ─────────────
CREATE TABLE course_editors (          -- 小編：只在還屬於這個中心時有效
  unit_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  can_create INTEGER NOT NULL DEFAULT 1,
  can_edit_others INTEGER NOT NULL DEFAULT 0,
  can_delete_others INTEGER NOT NULL DEFAULT 0,
  by_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (member_id, unit_id)
) WITHOUT ROWID;
CREATE TABLE course_helpers (          -- 這一堂的幫手：課程結束自動收回
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  member_id TEXT NOT NULL,
  can_review INTEGER NOT NULL DEFAULT 0, -- 審核報名
  can_edit INTEGER NOT NULL DEFAULT 0,  -- 上傳、編輯教材
  by_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (member_id, course_id)
) WITHOUT ROWID;
CREATE INDEX course_helpers_course ON course_helpers(course_id);
CREATE TABLE enrollments (             -- 這個人和這門課：pending 審核中／ok 可以上課
  member_id TEXT NOT NULL,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  state TEXT NOT NULL,
  order_id TEXT,
  at TEXT NOT NULL,
  hidden INTEGER NOT NULL DEFAULT 0,    -- 本人從「學習中」拿掉
  PRIMARY KEY (member_id, course_id)
) WITHOUT ROWID;
CREATE INDEX enrollments_course ON enrollments(course_id, state);

-- ───────────── 讚、留言、訂閱、計數（每種內容共用一套）─────────────
CREATE TABLE likes (
  kind TEXT NOT NULL,
  target_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (kind, target_id, member_id)
) WITHOUT ROWID;
CREATE INDEX likes_member ON likes(member_id, kind, at);
CREATE TABLE counts (                  -- 加起來的數字（讚、留言改的時候同一個 batch 一起加減）
  kind TEXT NOT NULL,
  target_id TEXT NOT NULL,
  likes INTEGER NOT NULL DEFAULT 0,
  guest_likes INTEGER NOT NULL DEFAULT 0,
  comments INTEGER NOT NULL DEFAULT 0,
  shares INTEGER NOT NULL DEFAULT 0,
  views INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (kind, target_id)
) WITHOUT ROWID;
CREATE TABLE comments (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  target_id TEXT NOT NULL,
  course_id TEXT,                       -- 在哪一門課裡留的（通知的連結用）
  lesson_id TEXT,
  parent_id TEXT,
  member_id TEXT NOT NULL,
  body TEXT NOT NULL,
  at_sec INTEGER,                       -- 影片的時間點
  mentions_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'ok',    -- ok／hidden
  hidden_by TEXT,
  pinned_at TEXT,
  pinned_by TEXT,
  net_hash TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  edited_at TEXT
);
CREATE INDEX comments_target ON comments(kind, target_id, created_at);
CREATE INDEX comments_parent ON comments(parent_id) WHERE parent_id IS NOT NULL;
CREATE INDEX comments_member ON comments(member_id, created_at);
CREATE TABLE follows (
  member_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  target_id TEXT NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (member_id, kind, target_id)
) WITHOUT ROWID;
CREATE INDEX follows_target ON follows(kind, target_id);

-- ───────────── 通知 ─────────────
CREATE TABLE notices (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL,
  type TEXT NOT NULL,
  group_key TEXT NOT NULL DEFAULT '',   -- 同一件事的代號：還沒讀的只留最新一則
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  link TEXT NOT NULL DEFAULT '',
  n INTEGER NOT NULL DEFAULT 1,         -- 合併了幾則
  read_at TEXT,
  created_at TEXT NOT NULL,
  push_state TEXT NOT NULL DEFAULT 'wait', -- wait 等著推播／done 推播過或不用推
  push_at TEXT,
  push_tries INTEGER NOT NULL DEFAULT 0,
  mailed_at TEXT
);
CREATE INDEX notices_member ON notices(member_id, created_at);
CREATE INDEX notices_group ON notices(group_key, member_id) WHERE group_key <> '';
CREATE INDEX notices_push ON notices(push_state, created_at) WHERE push_state = 'wait';
