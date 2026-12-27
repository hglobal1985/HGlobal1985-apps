-- 杜杜龍 2026-12-22：視頻號連結下載成影片後，視頻號上的資料（說明、原作者、原發布時間、主題標籤、互動數…）一起存進檔案，顯示在「資訊」分頁。
-- src_meta＝JSON（格式見 contract/locker.ts 的 FileOrigin）；空字串＝沒有，'{}'＝試過但讀不到。
ALTER TABLE locker_items ADD COLUMN src_meta TEXT NOT NULL DEFAULT '';
