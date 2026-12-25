-- 報名：一筆就是一個人報一門課。能不能上課看 enrollments（0001），這裡記「怎麼來的、誰審的」。
CREATE TABLE orders (
  id TEXT PRIMARY KEY,                 -- ORD-20261225-JYLAJG（舊通知、舊網址都存著，格式不可以改）
  member_id TEXT NOT NULL,
  course_id TEXT NOT NULL,             -- 課程永久刪掉以後紀錄還要在，所以不跟著刪
  title TEXT NOT NULL DEFAULT '',      -- 報名當下的課名
  state TEXT NOT NULL,                 -- pending 審核中／ok 已開通／back 退回／out 移除資格
  via TEXT NOT NULL DEFAULT '',        -- 空白＝一般／invite 有邀請碼／ask 沒有邀請碼、用申請的／batch 整個系列一起加入
  need INTEGER NOT NULL DEFAULT 0,     -- 1＝要人審核
  unit_id TEXT,                        -- 報名當下的中心（杜杜龍 2026-11-12 核准保存）
  unit_name TEXT NOT NULL DEFAULT '',
  ours INTEGER NOT NULL DEFAULT 0,     -- 1＝寰宇夥伴
  name TEXT NOT NULL DEFAULT '',       -- 報名當下的名字：名冊讀不到這個人才用
  why TEXT NOT NULL DEFAULT '',        -- 退回、移除的原因（會給本人看）
  by_id TEXT,                          -- 誰審的；空的＝系統直接開通
  done_at TEXT,
  told TEXT NOT NULL DEFAULT '',       -- 已經通知到哪個狀態；和 state 不一樣＝還要通知
  at TEXT NOT NULL
);
CREATE INDEX orders_member ON orders(member_id, at);
CREATE INDEX orders_course ON orders(course_id, at);
CREATE INDEX orders_at ON orders(at);
CREATE INDEX orders_wait ON orders(at) WHERE state = 'pending';

CREATE TABLE order_events (            -- 審核紀錄：誰、什麼時候、做了什麼
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  what TEXT NOT NULL,                  -- send 送出／ok 通過／back 退回／out 移除資格
  by_id TEXT NOT NULL,
  by_title TEXT NOT NULL DEFAULT '',   -- 當下的職稱（會長、這一堂的幫手…）
  text TEXT NOT NULL DEFAULT '',       -- 原因
  at TEXT NOT NULL
);
CREATE INDEX order_events_order ON order_events(order_id, at);

CREATE TABLE reviewer_rules (          -- 誰固定負責審哪些人的報名：一列一位審核的人
  kind TEXT NOT NULL,                  -- center 這個中心的人／team 這位上手的整個團隊
  target_id TEXT NOT NULL,             -- 中心編號／上手的會員編號
  member_id TEXT NOT NULL,             -- 負責審的人
  by_id TEXT NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (kind, target_id, member_id)
) WITHOUT ROWID;

CREATE TABLE helper_invites (          -- 邀請人當這一堂的幫手：一個網址只能用一次，24 小時內有效
  hash TEXT PRIMARY KEY,               -- 網址那一段的雜湊：看得到資料庫的人也打不開網址
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  can_review INTEGER NOT NULL DEFAULT 0,
  can_edit INTEGER NOT NULL DEFAULT 0,
  by_id TEXT NOT NULL,
  until TEXT NOT NULL,
  used_by TEXT,
  used_at TEXT
) WITHOUT ROWID;

CREATE TABLE code_tries (              -- 邀請碼打錯幾次：連錯五次停十分鐘
  member_id TEXT NOT NULL,
  course_id TEXT NOT NULL,
  fails INTEGER NOT NULL DEFAULT 0,
  until TEXT,                          -- 停到什麼時候
  PRIMARY KEY (member_id, course_id)
) WITHOUT ROWID;
