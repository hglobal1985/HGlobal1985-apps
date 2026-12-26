-- 檔案的預覽：封面（文件第一頁、影片的畫面、照片的小圖）、文件每一頁的字、插圖上的字。
-- 鑰匙是檔案內容的指紋（blobs.hash），同一份檔案不管放在教材、檔案庫、雲端檔案，全站只做一次。封面放在 blobs.thumb_key。
CREATE TABLE previews (
  hash TEXT PRIMARY KEY,
  ext TEXT NOT NULL,                   -- 用哪一種方法做（previews/kinds.ts）
  cover INTEGER NOT NULL DEFAULT 0,    -- 0 還沒做、1 做好（或不用做）、-1 失敗一次等一下再試、-2 不再試
  text INTEGER NOT NULL DEFAULT 0,     -- 每一頁的字：同上
  pages INTEGER NOT NULL DEFAULT 0,    -- 一共幾頁；0＝不知道
  cover_why TEXT NOT NULL DEFAULT '',  -- 上次為什麼沒做成
  text_why TEXT NOT NULL DEFAULT '',
  at TEXT NOT NULL,                    -- 什麼時候排進來的：新的先做
  tried_at TEXT                        -- 上次什麼時候做的（算今天做了幾份）
) WITHOUT ROWID;
CREATE INDEX previews_cover ON previews(cover, at);
CREATE INDEX previews_text ON previews(text, at);
CREATE INDEX previews_tried ON previews(tried_at) WHERE tried_at IS NOT NULL;

CREATE TABLE preview_pages (           -- 每一頁的字
  hash TEXT NOT NULL,
  page INTEGER NOT NULL,
  text TEXT NOT NULL DEFAULT '',
  find_id INTEGER NOT NULL DEFAULT 0,  -- 放進搜尋索引的編號；0 還沒放、-1 沒有字
  PRIMARY KEY (hash, page)
) WITHOUT ROWID;
CREATE INDEX preview_pages_find ON preview_pages(find_id);

CREATE TABLE preview_pics (            -- 哪一頁有哪幾張值得讀字的圖
  hash TEXT NOT NULL,
  page INTEGER NOT NULL,
  pos INTEGER NOT NULL,
  pic TEXT NOT NULL,                   -- 圖的指紋；圖在讀完以前放在 docimg/<指紋>.jpg
  PRIMARY KEY (hash, page, pos)
) WITHOUT ROWID;
CREATE INDEX preview_pics_pic ON preview_pics(pic);

CREATE TABLE pic_texts (               -- 圖上的字：同一張圖（同一個 Logo）全站只讀一次
  pic TEXT PRIMARY KEY,
  state TEXT NOT NULL DEFAULT 'queued', -- queued、done、failed
  text TEXT NOT NULL DEFAULT '',
  tries INTEGER NOT NULL DEFAULT 0,
  at TEXT NOT NULL
) WITHOUT ROWID;
CREATE INDEX pic_texts_state ON pic_texts(state, tries, at);

-- 文件裡寫過哪些字。只存索引、不存文字；改過的那一頁換一個新編號。
CREATE VIRTUAL TABLE preview_find USING fts5(words, content = '', detail = none, tokenize = 'unicode61 remove_diacritics 0');
