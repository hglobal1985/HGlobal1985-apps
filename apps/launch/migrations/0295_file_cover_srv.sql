-- 背景封面（杜杜龍 2026-12-19「上傳檔案後，在後台背景由系統自動讀取第一頁作為封面圖」）：
-- 課程檔案下載的 PowerPoint／Word／PDF 由雲端瀏覽器照原本排版畫第一頁存成封面（core/doc-cover.ts）。
-- 記在底層檔案庫（同一份內容只做一次）：0＝還沒做、1＝做好了、-1＝失敗一次、-2＝失敗兩次不再自動試。
ALTER TABLE file_blobs ADD COLUMN cover_srv INTEGER NOT NULL DEFAULT 0;
CREATE INDEX idx_file_blobs_cover ON file_blobs(cover_srv) WHERE cover_srv < 1;
