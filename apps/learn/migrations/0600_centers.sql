-- 中心頁、每月課表、照片（負責：6 走）。中心的名單和名字以會員中心為準，這裡只放行動大學自己的部分；unit_id＝名冊的中心編號。

CREATE TABLE center_info (
  unit_id TEXT PRIMARY KEY,
  shown_name TEXT NOT NULL DEFAULT '',   -- 中心頁、中心卡另外顯示的名字；空白＝照會員中心的
  address TEXT NOT NULL DEFAULT '',
  map_url TEXT NOT NULL DEFAULT '',      -- 地圖網址；空白＝用地址去找
  parking_json TEXT NOT NULL DEFAULT '[]', -- [{ name, url, min }]，min＝走到中心幾分鐘
  parking_list_id TEXT,                  -- 用哪一份停車場清單；空白＝自己填的
  by_id TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
) WITHOUT ROWID;

CREATE TABLE parking_lists (             -- 好幾個中心共用的停車場
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  spots_json TEXT NOT NULL DEFAULT '[]', -- [{ name, url }]
  pos INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
) WITHOUT ROWID;

CREATE TABLE center_schedules (          -- 每月課表：一個中心一個月一張圖
  unit_id TEXT NOT NULL,
  ym TEXT NOT NULL,                      -- 2026-12
  pic_key TEXT NOT NULL,
  ver INTEGER NOT NULL DEFAULT 1,
  shape REAL NOT NULL DEFAULT 0,         -- 圖的寬÷高（畫面先留好位置才不會跳）；0＝還沒量、-1＝量不出來
  by_id TEXT NOT NULL DEFAULT '',
  at TEXT NOT NULL,
  PRIMARY KEY (unit_id, ym)
) WITHOUT ROWID;
CREATE INDEX center_schedules_ym ON center_schedules(ym);
CREATE INDEX center_schedules_shape ON center_schedules(ym) WHERE shape = 0;

CREATE TABLE photos (                    -- 中心、食譜、課程區塊的照片（課程自己的封面和海報在 courses）
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,                    -- center 中心／recipe 食譜／block 課程的區塊
  target_id TEXT NOT NULL,
  use TEXT NOT NULL,                     -- cover 封面照片／edm 活動海報／photo 照片
  pos REAL NOT NULL DEFAULT 0,           -- 封面照片、食譜照片的順序（海報照活動日期排，不看它）
  file_key TEXT NOT NULL,
  width INTEGER NOT NULL DEFAULT 0,
  height INTEGER NOT NULL DEFAULT 0,
  bytes INTEGER NOT NULL DEFAULT 0,
  video_key TEXT,                        -- 短片：影片放哪裡（file_key 是它的封面）
  seconds INTEGER NOT NULL DEFAULT 0,
  info_json TEXT NOT NULL DEFAULT '{}',  -- 拍攝時間、相機、原本的檔名；位置只給管理的人看
  by_id TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX photos_owner ON photos(kind, target_id, use, pos);
CREATE INDEX photos_new ON photos(created_at);
CREATE INDEX photos_file ON photos(file_key);

CREATE TABLE image_texts (               -- 圖上的字：同一張圖只讀一次，放在哪裡都能用（課程的海報也在這裡）
  image TEXT PRIMARY KEY,                -- 圖的 R2 位置
  kind TEXT NOT NULL,                    -- poster 海報（讀字、活動日期）／photo 照片（讀字、看圖說是什麼場面）
  state TEXT NOT NULL DEFAULT 'wait',    -- wait 等 AI 讀／done 好了（人填的也算）／fail 讀不出來
  text TEXT NOT NULL DEFAULT '',
  fields_json TEXT,                      -- 照欄位整理好的 [[欄位, 內容]…]
  more TEXT NOT NULL DEFAULT '',         -- 放不進任何欄位的字
  scene TEXT NOT NULL DEFAULT '',        -- 看圖說是什麼場面（搜尋用）
  happened_on TEXT,                      -- 海報上寫的活動日期（人改過的以人為準）
  tries INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',         -- 用哪個模型讀的、為什麼讀不出來
  at TEXT NOT NULL
) WITHOUT ROWID;
CREATE INDEX image_texts_wait ON image_texts(at) WHERE state = 'wait';
