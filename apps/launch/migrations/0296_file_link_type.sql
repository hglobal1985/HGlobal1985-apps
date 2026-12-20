-- 連結類型先看內容（杜杜龍 2026-12-19「萬一這些平台的某連結不是影片內容呢？例如照片或文章」→ 確定是影片才歸影片；Canva 用雲端瀏覽器判斷）。
-- link_chk：0＝還沒判斷、1＝判斷完、-1＝失敗一次、-2＝不再自動試（core/link-type.ts）。ftype_lock＝管理員手動改過類型，系統不再自動改。
ALTER TABLE file_meta ADD COLUMN link_chk INTEGER NOT NULL DEFAULT 1;
ALTER TABLE file_meta ADD COLUMN ftype_lock INTEGER NOT NULL DEFAULT 0;
UPDATE file_meta SET link_chk = 0 WHERE item_id IN (SELECT id FROM locker_items WHERE owner_sub = 'fm-library' AND kind = 'link');
CREATE INDEX idx_file_meta_link_chk ON file_meta(link_chk) WHERE link_chk < 1;
