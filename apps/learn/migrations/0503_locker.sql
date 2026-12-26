-- 雲端檔案（以前叫 Line 儲存櫃）。誰看得到的判斷只在 domains/locker/see.ts（負責：5 說）

CREATE TABLE lockers (                 -- 一位會員一列：他的設定（第一次用到才有）
  member_id TEXT PRIMARY KEY,
  slug TEXT,                           -- 很早以前的網址 /finder/Line儲存櫃/<名字> 用的
  code_ok INTEGER NOT NULL DEFAULT 0,  -- 1＝本人確認過會員編號
  terms INTEGER NOT NULL DEFAULT 0,    -- 看過第幾版的使用規則
  def_line_json TEXT,                  -- LINE 傳來的新檔案預設誰看得到（沒設＝公開）
  def_upload_json TEXT,                -- 在 App 新增的（沒設＝每次都問）
  scope TEXT NOT NULL DEFAULT 'mine',  -- 搜尋：mine 自己的、all 全站看得到的
  quota_gb REAL,                       -- 個別指定的容量，0＝不限；沒有＝照獎銜
  quota_note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
) WITHOUT ROWID;
CREATE INDEX lockers_slug ON lockers(slug) WHERE slug IS NOT NULL;
CREATE INDEX lockers_quota ON lockers(member_id) WHERE quota_gb IS NOT NULL;

CREATE TABLE locker_folders (
  id TEXT PRIMARY KEY,                 -- chat- 開頭＝「聊天檔案」：固定私密、不能刪
  owner_id TEXT NOT NULL,
  parent_id TEXT NOT NULL DEFAULT '',  -- 空白＝最外層
  name TEXT NOT NULL,
  slug TEXT,                           -- 自訂的網址名稱；沒有就用名字
  level TEXT NOT NULL DEFAULT 'public',
  rule_json TEXT,
  by_id TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
) WITHOUT ROWID;
CREATE INDEX locker_folders_owner ON locker_folders(owner_id);

CREATE TABLE locker_files (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  folder_id TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL,                  -- packages/shared/src/links.ts 的 FILE_KINDS
  name TEXT NOT NULL,
  file_key TEXT,                       -- 檔案在哪裡（連結沒有）
  hash TEXT,                           -- 檔案庫 blobs 的指紋
  thumb_key TEXT,                      -- 連結的預覽圖；檔案的縮圖在 blobs
  same TEXT NOT NULL DEFAULT '',       -- 擋重複：傳進來那一份的指紋；連結是網址
  url TEXT,
  embed_url TEXT,                      -- 可以在站內直接播的網址
  mime TEXT NOT NULL DEFAULT '',
  bytes INTEGER NOT NULL DEFAULT 0,
  bytes_in INTEGER NOT NULL DEFAULT 0, -- 壓縮以前多大
  width INTEGER NOT NULL DEFAULT 0,
  height INTEGER NOT NULL DEFAULT 0,
  seconds INTEGER NOT NULL DEFAULT 0,
  level TEXT NOT NULL DEFAULT 'public',
  rule_json TEXT,
  pending INTEGER NOT NULL DEFAULT 0,  -- 1＝以前從 LINE 存進來、主人一直沒選要給誰看：不進動態牆、不通知
  source TEXT NOT NULL DEFAULT 'upload', -- line、upload、chat
  src_ref TEXT,                        -- LINE 訊息編號：同一則不會存兩次
  code TEXT NOT NULL,                  -- 分享網址最後那一段：2026-k7m
  taken_on TEXT,                       -- 拍攝日期
  todo TEXT NOT NULL DEFAULT '',       -- 背景還要補的（fill.ts）
  tries INTEGER NOT NULL DEFAULT 0,
  grab TEXT NOT NULL DEFAULT '',       -- 視頻號下載成影片：doing、fail
  grab_note TEXT NOT NULL DEFAULT '',
  told INTEGER NOT NULL DEFAULT 0,     -- 1＝訂閱的人通知過了
  by_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,                     -- 30 天後才真的刪
  deleted_by TEXT,
  origin_json TEXT,                    -- 視頻號帶進來的說明、作者、當時的互動數
  tags_json TEXT,                      -- 標籤（視頻號的 #標籤、主人自己加的）：資訊分頁顯示、推薦同類內容
  body TEXT NOT NULL DEFAULT ''        -- 純文字檔的內容（搜尋用）；很長，放最後面，列清單時讀不到它
);
CREATE INDEX locker_files_owner ON locker_files(owner_id, created_at);
CREATE UNIQUE INDEX locker_files_ref ON locker_files(src_ref, owner_id) WHERE src_ref IS NOT NULL;
CREATE INDEX locker_files_key ON locker_files(file_key) WHERE file_key IS NOT NULL;
CREATE INDEX locker_files_thumb ON locker_files(thumb_key) WHERE thumb_key IS NOT NULL;
CREATE INDEX locker_files_hash ON locker_files(hash) WHERE hash IS NOT NULL;
CREATE INDEX locker_files_same ON locker_files(same) WHERE same <> '';
CREATE INDEX locker_files_new ON locker_files(created_at) WHERE deleted_at IS NULL;
CREATE INDEX locker_files_todo ON locker_files(created_at) WHERE todo <> '';
CREATE INDEX locker_files_gone ON locker_files(deleted_at) WHERE deleted_at IS NOT NULL;

CREATE TABLE locker_codes (            -- 發出去過的分享編號：新的、舊的都在，永遠打得開
  owner_id TEXT NOT NULL,
  code TEXT NOT NULL,
  file_id TEXT NOT NULL,               -- L＋LINE 訊息編號＝還在存的大檔先占的號
  PRIMARY KEY (owner_id, code)
) WITHOUT ROWID;
CREATE INDEX locker_codes_file ON locker_codes(file_id);
