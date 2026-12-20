-- 文件內容搜尋＋逐字稿分頁（杜杜龍 2026-12-19「所有的檔案內的文字，都辨識並納入文字辨識資料庫，作為日後搜尋用途」「簡報中的插圖也要列入文字圖片辨識」「辨識結果要列入預覽頁的逐字稿分頁」）。
-- 課程檔案下載與 LINE 雲頻道共用。轉檔容器（learn-convert）讀出每一頁的文字與插圖；插圖交給 AI（跟著後台 AI 模式）讀字。
-- locker_items.dtext：0＝還沒讀、1＝讀好了、-1＝失敗一次（下次再試）、-2 以下＝不再自動試。
ALTER TABLE locker_items ADD COLUMN dtext INTEGER NOT NULL DEFAULT 0;
ALTER TABLE locker_items ADD COLUMN dtext_pages INTEGER NOT NULL DEFAULT 0;
-- 每一頁的文字（最多 400 頁）
CREATE TABLE doc_pages (
  item_id TEXT NOT NULL,
  page INTEGER NOT NULL,
  text TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (item_id, page)
);
-- 每一頁有哪些圖要讀字（同一張圖用內容指紋 hash 只讀一次；whole＝整頁畫成的圖）
CREATE TABLE doc_imgs (
  item_id TEXT NOT NULL,
  page INTEGER NOT NULL,
  hash TEXT NOT NULL,
  whole INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (item_id, page, hash)
);
CREATE INDEX idx_doc_imgs_hash ON doc_imgs(hash);
-- 圖片讀字的結果（全站共用：同一張 Logo、同一張插圖出現在很多份檔案只讀一次）
-- status：''＝排隊、done＝讀好、failed＝讀不出來；r2_key＝讀之前暫存的圖（讀完就刪）
CREATE TABLE ocr_cache (
  hash TEXT PRIMARY KEY,
  text TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT '',
  tries INTEGER NOT NULL DEFAULT 0,
  r2_key TEXT,
  model TEXT NOT NULL DEFAULT '',
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_ocr_cache_status ON ocr_cache(status) WHERE status = '';
